"""Survey and poll APIs for InEveryUniverse.

Uses the existing user sessions, permission system, PostgreSQL connection wrapper,
and Supabase Storage for media binaries.
"""
import json
import math
import hashlib
import os
import re
import unicodedata
import uuid
from pathlib import Path
from urllib.parse import urlparse

import requests
from datetime import datetime

from flask import Blueprint, current_app, jsonify, request

from database.database import get_connection
from routes.authorization import require_permission, has_permission
from routes.user_auth import _current_user_id

surveys_bp = Blueprint("surveys", __name__)

SURVEY_TYPES = {"survey", "poll"}
SURVEY_STATUSES = {"draft", "scheduled", "active", "closed", "archived"}
ACCESS_TYPES = {"everyone", "logged_in", "beta_testers"}
IDENTITY_MODES = {"anonymous", "profile"}
RESULT_VISIBILITIES = {"admin", "public", "after_close"}
QUESTION_TYPES = {
    "single", "multiple", "short", "long", "rating", "scale", "yesno", "media_choice"
}


def _json_object(value, field):
    if value is None:
        return {}
    if not isinstance(value, dict):
        raise ValueError(f"Pole {field} musí být objekt.")
    # Ensure it can be safely serialized before passing it to PostgreSQL.
    try:
        json.dumps(value, ensure_ascii=False)
    except (TypeError, ValueError):
        raise ValueError(f"Pole {field} obsahuje nepodporovaná data.")
    return value


def _text(data, key, *, required=False, limit=500, default=""):
    value = data.get(key, default)
    if value is None:
        value = ""
    if not isinstance(value, str):
        raise ValueError(f"Pole {key} musí být text.")
    value = value.strip()
    if required and not value:
        raise ValueError("Vyplň název dotazníku.")
    if len(value) > limit:
        raise ValueError(f"Pole {key} může mít nejvýše {limit} znaků.")
    return value


def _slugify(value):
    value = unicodedata.normalize("NFKD", value or "")
    value = "".join(char for char in value if not unicodedata.combining(char))
    value = re.sub(r"[^a-zA-Z0-9]+", "-", value.lower()).strip("-")
    return value[:220].strip("-") or "dotaznik"


def _parse_datetime(value, field):
    if value in (None, ""):
        return None
    if not isinstance(value, str):
        raise ValueError(f"Pole {field} musí být datum a čas.")
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        raise ValueError(f"Pole {field} obsahuje neplatné datum a čas.")


def _survey_values(data, *, partial=False):
    if not isinstance(data, dict):
        raise ValueError("Neplatná data dotazníku.")
    values = {}
    if not partial or "title" in data:
        values["title"] = _text(data, "title", required=True, limit=240)
    if not partial or "slug" in data or "title" in data:
        raw_slug = _text(data, "slug", limit=220) if "slug" in data else values.get("title", "")
        values["slug"] = _slugify(raw_slug)
    if not partial or "description" in data:
        values["description"] = _text(data, "description", limit=10000)
    if not partial or "category" in data:
        values["category"] = data.get("category", "community")
        if values["category"] not in {"community", "books", "music", "design", "ideas", "other"}:
            raise ValueError("Neplatná rubrika dotazníku.")
    if not partial or "type" in data:
        values["type"] = data.get("type", "survey")
        if values["type"] not in SURVEY_TYPES:
            raise ValueError("Typ musí být survey nebo poll.")
    if not partial or "status" in data:
        values["status"] = data.get("status", "draft")
        if values["status"] not in SURVEY_STATUSES:
            raise ValueError("Neplatný stav dotazníku.")
    for key, allowed, default in (
        ("access_type", ACCESS_TYPES, "everyone"),
        ("identity_mode", IDENTITY_MODES, "anonymous"),
        ("results_visibility", RESULT_VISIBILITIES, "admin"),
    ):
        if not partial or key in data:
            values[key] = data.get(key, default)
            if values[key] not in allowed:
                raise ValueError(f"Pole {key} má nepovolenou hodnotu.")
    if not partial or "allow_multiple_responses" in data:
        flag = data.get("allow_multiple_responses", False)
        if not isinstance(flag, bool):
            raise ValueError("allow_multiple_responses musí být true nebo false.")
        values["allow_multiple_responses"] = flag
    for key in ("intro_content", "thank_you_content"):
        if not partial or key in data:
            values[key] = _json_object(data.get(key), key)
    for key in ("starts_at", "ends_at"):
        if not partial or key in data:
            values[key] = _parse_datetime(data.get(key), key)
    start = values.get("starts_at")
    end = values.get("ends_at")
    if start is not None and end is not None and end <= start:
        raise ValueError("Konec dotazníku musí být později než jeho začátek.")
    return values


def _slug_available(cursor, slug, exclude_id=None):
    if exclude_id is None:
        cursor.execute("SELECT id FROM surveys WHERE slug = ?", (slug,))
    else:
        cursor.execute("SELECT id FROM surveys WHERE slug = ? AND id <> ?", (slug, exclude_id))
    return cursor.fetchone() is None


def _unique_slug(cursor, base, exclude_id=None):
    candidate = base
    suffix = 2
    while not _slug_available(cursor, candidate, exclude_id):
        tail = f"-{suffix}"
        candidate = f"{base[:220-len(tail)]}{tail}"
        suffix += 1
    return candidate


def _serialize(row):
    item = dict(row)
    for key in ("created_at", "updated_at", "starts_at", "ends_at"):
        value = item.get(key)
        item[key] = value.isoformat() if value else None
    for key in ("intro_content", "thank_you_content", "settings"):
        value = item.get(key)
        if isinstance(value, str):
            try:
                item[key] = json.loads(value)
            except (TypeError, ValueError):
                item[key] = {}
    return item


def _respondent_token_hash(survey_id):
    """Return a survey-scoped hash for the browser's anonymous respondent token."""
    token = request.headers.get("X-Survey-Respondent", "").strip()
    if not token or len(token) > 128:
        return None
    return hashlib.sha256(f"survey:{survey_id}:respondent:{token}".encode("utf-8")).hexdigest()


def _can_access_beta_surveys(cursor, user_id):
    """Allow users enrolled in the site's beta program to access beta surveys.

    Beta membership may be represented by the functional permission, a direct
    assignment to the reusable beta_testers profile, or a role linked to that
    profile. All three are explicit beta-program grants.
    """
    if user_id is None:
        return False

    if has_permission(cursor, user_id, "beta.features.access"):
        return True

    cursor.execute(
        """
        SELECT (
            EXISTS (
                SELECT 1
                FROM access_profile_users apu
                JOIN access_profiles ap ON ap.id = apu.profile_id
                WHERE apu.user_id = ?
                  AND ap.profile_key = 'beta_testers'
                  AND ap.is_active = TRUE
            )
            OR EXISTS (
                SELECT 1
                FROM app_user_roles ur
                JOIN access_profile_roles apr ON apr.role_id = ur.role_id
                JOIN access_profiles ap ON ap.id = apr.profile_id
                WHERE ur.user_id = ?
                  AND ap.profile_key = 'beta_testers'
                  AND ap.is_active = TRUE
            )
        ) AS allowed
        """,
        (user_id, user_id),
    )
    row = cursor.fetchone()
    return bool(row and row["allowed"])


def _get_survey(cursor, survey_id):
    cursor.execute(
        """SELECT s.*,
                  (SELECT COUNT(*) FROM survey_questions q WHERE q.survey_id=s.id AND q.is_active=TRUE) AS question_count,
                  (SELECT COUNT(*) FROM survey_responses r WHERE r.survey_id=s.id AND r.status='submitted') AS response_count
           FROM surveys s WHERE s.id=?""",
        (survey_id,),
    )
    row = cursor.fetchone()
    return _serialize(row) if row else None


def _get_questions(cursor, survey_id):
    cursor.execute(
        """SELECT id, survey_id, title, description, question_type, is_required,
                  sort_order, settings, is_active, created_at, updated_at
           FROM survey_questions WHERE survey_id=? ORDER BY sort_order, id""",
        (survey_id,),
    )
    questions = [_serialize(row) for row in cursor.fetchall()]
    for question in questions:
        cursor.execute(
            """SELECT id, question_id, label, description, sort_order, settings, is_active, created_at, updated_at
               FROM survey_options WHERE question_id=? ORDER BY sort_order, id""",
            (question["id"],),
        )
        question["options"] = [_serialize(row) for row in cursor.fetchall()]
        cursor.execute(
            """SELECT id, survey_id, question_id, option_id, media_type, source_type,
                      storage_key, external_url, embed_provider, title, description,
                      mime_type, file_size, duration_seconds, placement, sort_order, created_at
               FROM survey_media WHERE question_id=? OR option_id IN
                    (SELECT id FROM survey_options WHERE question_id=?)
               ORDER BY sort_order, id""",
            (question["id"], question["id"]),
        )
        question["media"] = [_serialize(row) for row in cursor.fetchall()]
        storage_base = os.getenv("SUPABASE_URL", "").rstrip("/")
        for media in question["media"]:
            if media.get("storage_key") and storage_base:
                media["public_url"] = f"{storage_base}/storage/v1/object/public/{SURVEY_MEDIA_BUCKET}/{media['storage_key']}"
    return questions


@surveys_bp.get("/api/surveys")
def public_list_surveys():
    """List currently available public surveys without exposing private drafts."""
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(
            """SELECT id, title, slug, description, category, access_type, type, status, created_at, updated_at,
                      starts_at, ends_at,
                      (SELECT COUNT(*) FROM survey_questions q WHERE q.survey_id=s.id AND q.is_active=TRUE) AS question_count
               FROM surveys s
               WHERE (status='active' OR (status='closed' AND results_visibility IN ('public','after_close')))
                 AND access_type IN ('everyone','logged_in','beta_testers')
                 AND (status='closed' OR (starts_at IS NULL OR starts_at <= NOW()))
                 AND (status='closed' OR (ends_at IS NULL OR ends_at > NOW()))
               ORDER BY created_at DESC, id DESC"""
        )
        rows = [_serialize(row) for row in cursor.fetchall()]
        user_id = _current_user_id()
        can_access_beta = _can_access_beta_surveys(cursor, user_id) if any(
            item.get("access_type") == "beta_testers" for item in rows
        ) else False
        rows = [
            item for item in rows
            if (item.get("access_type") != "logged_in" or user_id is not None)
            and (item.get("access_type") != "beta_testers" or can_access_beta)
        ]
        return jsonify({"surveys": rows})
    finally:
        connection.close()


@surveys_bp.get("/api/surveys/<int:survey_id>")
def public_get_survey(survey_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(
            """SELECT * FROM surveys WHERE id=?
               AND (status='active' OR (status='closed' AND results_visibility IN ('public','after_close')))
               AND (status='closed' OR ((starts_at IS NULL OR starts_at <= NOW())
                    AND (ends_at IS NULL OR ends_at > NOW())))""", (survey_id,)
        )
        row = cursor.fetchone()
        if not row:
            return jsonify({"message": "Tento dotazník už není dostupný."}), 404
        survey = _serialize(row)
        user_id = _current_user_id()
        if survey.get("access_type") == "logged_in" and user_id is None:
            return jsonify({"message": "Pro vyplnění tohoto dotazníku se musíš přihlásit."}), 401
        if survey.get("access_type") == "beta_testers" and not _can_access_beta_surveys(cursor, user_id):
            return jsonify({"message": "Tento dotazník je dostupný pouze beta testerům."}), 404
        already_responded = False
        if not survey.get("allow_multiple_responses"):
            if survey.get("identity_mode") == "profile" and user_id is not None:
                cursor.execute(
                    "SELECT id FROM survey_responses WHERE survey_id=? AND user_id=? AND status='submitted' LIMIT 1",
                    (survey_id, user_id),
                )
                already_responded = cursor.fetchone() is not None
            elif survey.get("identity_mode") == "anonymous":
                token_hash = _respondent_token_hash(survey_id)
                if token_hash:
                    cursor.execute(
                        """SELECT 1 FROM survey_response_tokens t
                           JOIN survey_responses r ON r.id=t.response_id
                           WHERE r.survey_id=? AND r.status='submitted'
                             AND t.token_type='respondent' AND t.token_hash=? LIMIT 1""",
                        (survey_id, token_hash),
                    )
                    already_responded = cursor.fetchone() is not None
        questions = _get_questions(cursor, survey_id)
        # Public forms only receive fields needed to render and submit the form.
        survey = {key: survey.get(key) for key in (
            "id", "title", "slug", "description", "category", "type", "status",
            "access_type", "identity_mode", "allow_multiple_responses", "results_visibility",
            "starts_at", "ends_at", "intro_content", "thank_you_content"
        )}
        survey["already_responded"] = already_responded
        survey["questions"] = [q for q in questions if q.get("is_active")]
        for q in survey["questions"]:
            q["options"] = [o for o in q.get("options", []) if o.get("is_active")]
            for media in q.get("media", []):
                media.pop("storage_key", None)
        return jsonify({"survey": survey})
    finally:
        connection.close()


@surveys_bp.post("/api/surveys/<int:survey_id>/responses")
def public_submit_response(survey_id):
    """Validate and persist one complete survey response atomically."""
    data = request.get_json(silent=True) or {}
    answers = data.get("answers")
    if not isinstance(answers, list):
        return jsonify({"message": "Odpovědi nejsou ve správném formátu."}), 400

    user_id = _current_user_id()
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(
            """SELECT id, access_type, identity_mode, allow_multiple_responses
               FROM surveys WHERE id=? AND status='active'
                 AND (starts_at IS NULL OR starts_at <= NOW())
                 AND (ends_at IS NULL OR ends_at > NOW())""",
            (survey_id,),
        )
        survey = cursor.fetchone()
        if not survey:
            return jsonify({"message": "Tento dotazník už není dostupný."}), 404
        if survey["access_type"] == "logged_in" and user_id is None:
            return jsonify({"message": "Pro vyplnění se musíš přihlásit."}), 401
        if survey["access_type"] == "beta_testers" and not _can_access_beta_surveys(cursor, user_id):
            return jsonify({"message": "Tento dotazník je dostupný pouze beta testerům."}), 404

        profile_mode = survey["identity_mode"] == "profile"
        if profile_mode and user_id is None:
            return jsonify({"message": "Pro tento dotazník je nutné přihlášení."}), 401
        # Enforce the repeat policy on the server. Profile surveys use the account;
        # anonymous surveys use a browser token whose hash is stored with the response.
        respondent_token_hash = None
        if not survey["allow_multiple_responses"]:
            if profile_mode:
                cursor.execute(
                    "SELECT pg_advisory_xact_lock(hashtext(?))",
                    (f"survey-repeat:{survey_id}:profile:{user_id}",),
                )
                cursor.execute(
                    "SELECT id FROM survey_responses WHERE survey_id=? AND user_id=? AND status='submitted' LIMIT 1",
                    (survey_id, user_id),
                )
                if cursor.fetchone():
                    return jsonify({"message": "Už jsi tento dotazník vyplnil/a. Děkujeme za odpověď!"}), 409
            else:
                respondent_token_hash = _respondent_token_hash(survey_id)
                if not respondent_token_hash:
                    return jsonify({"message": "Nepodařilo se ověřit návštěvnický identifikátor. Obnov stránku a zkus to znovu."}), 400
                cursor.execute(
                    "SELECT pg_advisory_xact_lock(hashtext(?))",
                    (f"survey-repeat:{survey_id}:anonymous:{respondent_token_hash}",),
                )
                cursor.execute(
                    """SELECT 1 FROM survey_response_tokens t
                       JOIN survey_responses r ON r.id=t.response_id
                       WHERE r.survey_id=? AND r.status='submitted'
                         AND t.token_type='respondent' AND t.token_hash=? LIMIT 1""",
                    (survey_id, respondent_token_hash),
                )
                if cursor.fetchone():
                    return jsonify({"message": "Už jsi tento dotazník vyplnil/a. Děkujeme za odpověď!"}), 409

        cursor.execute(
            """SELECT id, question_type, is_required, settings
               FROM survey_questions WHERE survey_id=? AND is_active=TRUE""",
            (survey_id,),
        )
        questions = {int(row["id"]): row for row in cursor.fetchall()}

        # Reject malformed, duplicated, or foreign question IDs instead of
        # silently dropping answers and creating incomplete submissions.
        answer_map = {}
        for item in answers:
            if not isinstance(item, dict) or not str(item.get("question_id", "")).isdigit():
                return jsonify({"message": "Jedna z odpovědí nemá platnou otázku."}), 400
            qid = int(item["question_id"])
            if qid not in questions:
                return jsonify({"message": "Odpověď odkazuje na otázku, která do tohoto dotazníku nepatří nebo už není aktivní."}), 400
            if qid in answer_map:
                return jsonify({"message": "Stejná otázka je v odpovědích uvedena vícekrát."}), 400
            answer_map[qid] = item

        normalized = {}
        for qid, question in questions.items():
            answer = answer_map.get(qid, {})
            qtype = question["question_type"]
            value = answer.get("value")

            if qtype in {"single", "media_choice", "multiple"}:
                if qtype == "multiple":
                    raw_ids = answer.get("option_ids", [])
                    if raw_ids is None:
                        raw_ids = []
                    if not isinstance(raw_ids, list):
                        return jsonify({"message": "Vybrané možnosti nemají správný formát."}), 400
                else:
                    raw_ids = answer.get("option_ids")
                    if raw_ids is None:
                        raw_id = answer.get("option_id")
                        raw_ids = [] if raw_id in (None, "") else [raw_id]
                    if not isinstance(raw_ids, list):
                        return jsonify({"message": "Vybraná možnost nemá správný formát."}), 400
                try:
                    option_ids = list(dict.fromkeys(int(option_id) for option_id in raw_ids))
                except (TypeError, ValueError):
                    return jsonify({"message": "Vybraná možnost není platná."}), 400
                if qtype != "multiple" and len(option_ids) > 1:
                    return jsonify({"message": "Tato otázka dovoluje vybrat pouze jednu možnost."}), 400
                if option_ids:
                    cursor.execute(
                        "SELECT id FROM survey_options WHERE question_id=? AND is_active=TRUE AND id = ANY(?)",
                        (qid, option_ids),
                    )
                    valid_ids = {int(row["id"]) for row in cursor.fetchall()}
                    if valid_ids != set(option_ids):
                        return jsonify({"message": "Jedna z vybraných možností už není dostupná."}), 400
                if question["is_required"] and not option_ids:
                    return jsonify({"message": "Vyplň všechny povinné otázky."}), 400
                if option_ids:
                    normalized[qid] = {"option_ids": option_ids}
                continue

            if qtype == "yesno":
                if value is None:
                    if question["is_required"]:
                        return jsonify({"message": "Vyplň všechny povinné otázky."}), 400
                    continue
                if not isinstance(value, bool):
                    return jsonify({"message": "Odpověď Ano/Ne nemá správný formát."}), 400
                normalized[qid] = {"boolean_value": value}
                continue

            if qtype in {"rating", "scale"}:
                if value in (None, ""):
                    if question["is_required"]:
                        return jsonify({"message": "Vyplň všechny povinné otázky."}), 400
                    continue
                if isinstance(value, bool):
                    return jsonify({"message": "Číselná odpověď nemá správný formát."}), 400
                try:
                    number = float(value)
                except (TypeError, ValueError):
                    return jsonify({"message": "Číselná odpověď nemá správný formát."}), 400
                if not math.isfinite(number):
                    return jsonify({"message": "Číselná odpověď není platná."}), 400
                if qtype == "rating":
                    if number < 1 or number > 5 or not number.is_integer():
                        return jsonify({"message": "Hodnocení musí být celé číslo od 1 do 5."}), 400
                else:
                    settings = question.get("settings") or {}
                    if isinstance(settings, str):
                        try: settings = json.loads(settings)
                        except (TypeError, ValueError): settings = {}
                    try:
                        minimum = float(settings.get("min", 1))
                        maximum = float(settings.get("max", 10))
                    except (TypeError, ValueError):
                        return jsonify({"message": "Nastavení číselné škály není platné."}), 400
                    if not math.isfinite(minimum) or not math.isfinite(maximum) or minimum > maximum or number < minimum or number > maximum:
                        return jsonify({"message": "Odpověď je mimo povolený rozsah škály."}), 400
                normalized[qid] = {"number_value": number}
                continue

            if qtype in {"short", "long"}:
                if value is None:
                    text_value = ""
                elif isinstance(value, str):
                    text_value = value.strip()
                else:
                    return jsonify({"message": "Textová odpověď nemá správný formát."}), 400
                max_length = 1000 if qtype == "short" else 20000
                if len(text_value) > max_length:
                    return jsonify({"message": "Textová odpověď je příliš dlouhá."}), 400
                if question["is_required"] and not text_value:
                    return jsonify({"message": "Vyplň všechny povinné otázky."}), 400
                if text_value:
                    normalized[qid] = {"text_value": text_value}
                continue

            return jsonify({"message": "Dotazník obsahuje nepodporovaný typ otázky."}), 400

        cursor.execute(
            """INSERT INTO survey_responses (survey_id,user_id,respondent_mode,status,submitted_at)
               VALUES (?,?,?,'submitted',NOW()) RETURNING id""",
            (survey_id, user_id if profile_mode else None, "profile" if profile_mode else "anonymous"),
        )
        response_id = cursor.fetchone()["id"]
        if respondent_token_hash:
            cursor.execute(
                """INSERT INTO survey_response_tokens (response_id, token_hash, token_type)
                   VALUES (?, ?, 'respondent')""",
                (response_id, respondent_token_hash),
            )
        for qid, answer in normalized.items():
            cursor.execute(
                """INSERT INTO survey_answers (response_id,survey_id,question_id,text_value,number_value,boolean_value)
                   VALUES (?,?,?,?,?,?) RETURNING id""",
                (response_id, survey_id, qid, answer.get("text_value"), answer.get("number_value"), answer.get("boolean_value")),
            )
            answer_id = cursor.fetchone()["id"]
            for option_id in answer.get("option_ids", []):
                cursor.execute(
                    "INSERT INTO survey_answer_options (answer_id,question_id,option_id) VALUES (?,?,?)",
                    (answer_id, qid, option_id),
                )

        if user_id is not None:
            from services.badge_awards import record_badge_event
            record_badge_event(
                cursor, user_id, "questionnaire_completed",
                reference_key=f"survey-response:{response_id}",
                subject_key=str(survey_id),
                event_data={"survey_id": survey_id, "response_id": response_id},
            )

        connection.commit()
        return jsonify({"message": "Děkujeme za odpověď!", "response_id": response_id}), 201
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def _build_survey_results(cursor, survey_id, include_individual=False):
    """Build aggregate results and, for administrators, individual submissions."""
    cursor.execute(
        "SELECT COUNT(*) AS total FROM survey_responses WHERE survey_id=? AND status='submitted'",
        (survey_id,),
    )
    total = int(cursor.fetchone()["total"] or 0)
    cursor.execute(
        "SELECT id, title, question_type, settings, sort_order FROM survey_questions "
        "WHERE survey_id=? AND is_active=TRUE ORDER BY sort_order, id",
        (survey_id,),
    )
    questions = []
    for question_row in cursor.fetchall():
        question = _serialize(question_row)
        qid = int(question["id"])
        cursor.execute(
            "SELECT id, label, sort_order FROM survey_options WHERE question_id=? ORDER BY sort_order, id",
            (qid,),
        )
        options = [dict(row) for row in cursor.fetchall()]
        cursor.execute(
            """SELECT a.text_value, a.number_value, a.boolean_value, sao.option_id
               FROM survey_answers a
               LEFT JOIN survey_answer_options sao ON sao.answer_id=a.id
               JOIN survey_responses r ON r.id=a.response_id
               WHERE a.question_id=? AND r.status='submitted'""",
            (qid,),
        )
        rows = [dict(row) for row in cursor.fetchall()]
        option_counts = {int(option["id"]): 0 for option in options}
        text_values, number_values, boolean_counts = [], [], {"yes": 0, "no": 0}
        answered = set()
        for row in rows:
            if row.get("option_id") is not None:
                oid = int(row["option_id"])
                if oid in option_counts: option_counts[oid] += 1
                answered.add(oid)
            if row.get("text_value"):
                text_values.append(row["text_value"])
            if row.get("number_value") is not None:
                number_values.append(float(row["number_value"]))
            if row.get("boolean_value") is not None:
                boolean_counts["yes" if row["boolean_value"] else "no"] += 1
        # Count answered submissions separately from option selections.
        cursor.execute(
            "SELECT COUNT(DISTINCT a.response_id) AS count FROM survey_answers a "
            "JOIN survey_responses r ON r.id=a.response_id WHERE a.question_id=? AND r.status='submitted'",
            (qid,),
        )
        answered_count = int(cursor.fetchone()["count"] or 0)
        summary = {
            "id": qid, "title": question["title"], "question_type": question["question_type"],
            "answered_count": answered_count,
            "options": [{"id": int(option["id"]), "label": option["label"], "count": option_counts[int(option["id"])]} for option in options],
            "text_answers": text_values,
            "number_answers": number_values,
            "boolean_counts": boolean_counts,
            "average": (sum(number_values) / len(number_values)) if number_values else None,
        }
        if include_individual:
            cursor.execute(
                """SELECT r.id AS response_id, r.submitted_at, r.respondent_mode,
                          CASE WHEN r.respondent_mode='profile' THEN COALESCE(NULLIF(u.display_name, ''), u.username) ELSE NULL END AS respondent_name,
                          a.text_value, a.number_value, a.boolean_value
                   FROM survey_answers a
                   JOIN survey_responses r ON r.id=a.response_id
                   LEFT JOIN app_users u ON u.id=r.user_id
                   WHERE a.question_id=? AND r.survey_id=? AND r.status='submitted'
                   ORDER BY r.submitted_at DESC, r.id DESC""",
                (qid, survey_id),
            )
            question_answers = []
            for answer_row in cursor.fetchall():
                item = dict(answer_row)
                cursor.execute(
                    """SELECT o.label FROM survey_answer_options sao
                       JOIN survey_options o ON o.id=sao.option_id
                       JOIN survey_answers a ON a.id=sao.answer_id
                       WHERE a.response_id=? AND a.question_id=? ORDER BY o.sort_order, o.id""",
                    (item["response_id"], qid),
                )
                item["options"] = [option["label"] for option in cursor.fetchall()]
                item["respondent_name"] = item.get("respondent_name") or ("Anonymní respondent" if item.get("respondent_mode") == "anonymous" else "Neznámý uživatel")
                item["submitted_at"] = item["submitted_at"].isoformat() if item.get("submitted_at") else None
                if item.get("number_value") is not None:
                    item["number_value"] = float(item["number_value"])
                question_answers.append(item)
            summary["all_answers"] = question_answers
        questions.append(summary)

    result = {"response_count": total, "questions": questions}
    if include_individual:
        cursor.execute(
            """SELECT r.id, r.respondent_mode, r.submitted_at,
                      CASE WHEN r.respondent_mode='profile' THEN COALESCE(NULLIF(u.display_name, ''), u.username) ELSE NULL END AS respondent_name
               FROM survey_responses r LEFT JOIN app_users u ON u.id=r.user_id
               WHERE r.survey_id=? AND r.status='submitted' ORDER BY r.submitted_at DESC, r.id DESC""",
            (survey_id,),
        )
        responses = []
        for response_row in cursor.fetchall():
            response = dict(response_row)
            response["respondent_name"] = response.get("respondent_name") or ("Anonymní respondent" if response.get("respondent_mode") == "anonymous" else "Neznámý uživatel")
            response["submitted_at"] = response["submitted_at"].isoformat() if response.get("submitted_at") else None
            cursor.execute(
                """SELECT a.question_id, a.text_value, a.number_value, a.boolean_value,
                          q.title, q.question_type
                   FROM survey_answers a JOIN survey_questions q ON q.id=a.question_id
                   WHERE a.response_id=? ORDER BY q.sort_order, q.id""",
                (response["id"],),
            )
            answer_items = []
            for answer_row in cursor.fetchall():
                answer = dict(answer_row)
                cursor.execute(
                    "SELECT o.label FROM survey_answer_options sao JOIN survey_options o ON o.id=sao.option_id "
                    "WHERE sao.question_id=? AND sao.answer_id=(SELECT id FROM survey_answers WHERE response_id=? AND question_id=?) "
                    "ORDER BY o.sort_order, o.id",
                    (answer["question_id"], response["id"], answer["question_id"]),
                )
                answer["options"] = [row["label"] for row in cursor.fetchall()]
                if answer.get("number_value") is not None: answer["number_value"] = float(answer["number_value"])
                answer_items.append(answer)
            response["answers"] = answer_items
            responses.append(response)
        result["responses"] = responses
    return result


@surveys_bp.get("/api/surveys/<int:survey_id>/results")
def public_survey_results(survey_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("SELECT id, status, access_type, results_visibility FROM surveys WHERE id=?", (survey_id,))
        survey = cursor.fetchone()
        if not survey:
            return jsonify({"message": "Dotazník nebyl nalezen."}), 404
        if survey["access_type"] == "beta_testers" and not _can_access_beta_surveys(cursor, _current_user_id()):
            return jsonify({"message": "Výsledky tohoto dotazníku jsou dostupné pouze beta testerům."}), 404
        visibility = survey["results_visibility"]
        is_closed = survey["status"] in {"closed", "archived"}
        if visibility == "admin" or (visibility == "after_close" and not is_closed):
            return jsonify({"message": "Výsledky tohoto dotazníku nejsou veřejné."}), 403
        if survey["status"] not in {"active", "closed"}:
            return jsonify({"message": "Výsledky zatím nejsou dostupné."}), 404
        return jsonify({"results": _build_survey_results(cursor, survey_id)})
    finally:
        connection.close()


@surveys_bp.get("/api/admin/surveys/<int:survey_id>/results")
@require_permission("surveys.manage")
def admin_survey_results(survey_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("SELECT id FROM surveys WHERE id=?", (survey_id,))
        if not cursor.fetchone():
            return jsonify({"message": "Dotazník nebyl nalezen."}), 404
        return jsonify({"results": _build_survey_results(cursor, survey_id, include_individual=True)})
    finally:
        connection.close()


@surveys_bp.get("/api/admin/surveys")
@require_permission("surveys.manage")
def admin_list_surveys():
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(
            """SELECT s.*,
                      (SELECT COUNT(*) FROM survey_questions q WHERE q.survey_id=s.id AND q.is_active=TRUE) AS question_count,
                      (SELECT COUNT(*) FROM survey_responses r WHERE r.survey_id=s.id AND r.status='submitted') AS response_count
               FROM surveys s ORDER BY s.updated_at DESC, s.id DESC"""
        )
        return jsonify({"surveys": [_serialize(row) for row in cursor.fetchall()]})
    finally:
        connection.close()


@surveys_bp.post("/api/admin/surveys")
@require_permission("surveys.manage")
def admin_create_survey():
    data = request.get_json(silent=True) or {}
    try:
        values = _survey_values(data)
    except ValueError as error:
        return jsonify({"message": str(error)}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor()
        values["slug"] = _unique_slug(cursor, values["slug"])
        cursor.execute(
            """INSERT INTO surveys
               (title, slug, description, category, type, status, intro_content, thank_you_content,
                access_type, identity_mode, results_visibility, allow_multiple_responses,
                starts_at, ends_at, created_by)
               VALUES (?, ?, ?, ?, ?, ?, ?::jsonb, ?::jsonb, ?, ?, ?, ?, ?, ?, ?)
               RETURNING id""",
            (values["title"], values["slug"], values["description"], values["category"], values["type"], values["status"],
             json.dumps(values["intro_content"], ensure_ascii=False),
             json.dumps(values["thank_you_content"], ensure_ascii=False), values["access_type"],
             values["identity_mode"], values["results_visibility"], values["allow_multiple_responses"],
             values["starts_at"], values["ends_at"], request.user_id),
        )
        survey_id = cursor.fetchone()["id"]
        connection.commit()
        return jsonify({"message": "Dotazník byl vytvořen.", "survey": _get_survey(cursor, survey_id)}), 201
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@surveys_bp.get("/api/admin/surveys/<int:survey_id>")
@require_permission("surveys.manage")
def admin_get_survey(survey_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        survey = _get_survey(cursor, survey_id)
        if not survey:
            return jsonify({"message": "Dotazník nebyl nalezen."}), 404
        survey["questions"] = _get_questions(cursor, survey_id)
        cursor.execute(
            """SELECT id, survey_id, question_id, option_id, media_type, source_type,
                      storage_key, external_url, embed_provider, title, description,
                      mime_type, file_size, duration_seconds, placement, sort_order, created_at
               FROM survey_media WHERE survey_id=? ORDER BY sort_order, id""",
            (survey_id,),
        )
        survey["media"] = [_serialize(row) for row in cursor.fetchall()]
        return jsonify({"survey": survey})
    finally:
        connection.close()


@surveys_bp.patch("/api/admin/surveys/<int:survey_id>")
@require_permission("surveys.manage")
def admin_update_survey(survey_id):
    data = request.get_json(silent=True) or {}
    try:
        values = _survey_values(data, partial=True)
    except ValueError as error:
        return jsonify({"message": str(error)}), 400
    if not values:
        return jsonify({"message": "Nejsou uvedeny žádné změny."}), 400
    if values.get("status") in {"active", "scheduled"}:
        return jsonify({"message": "Publikování a naplánování se provádí samostatnou akcí Publikovat."}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor()
        if not _get_survey(cursor, survey_id):
            return jsonify({"message": "Dotazník nebyl nalezen."}), 404
        if "slug" in values:
            values["slug"] = _unique_slug(cursor, values["slug"], survey_id)
        assignments = []
        params = []
        json_fields = {"intro_content", "thank_you_content"}
        for key, value in values.items():
            assignments.append(f"{key}=?::jsonb" if key in json_fields else f"{key}=?")
            params.append(json.dumps(value, ensure_ascii=False) if key in json_fields else value)
        assignments.append("updated_at=NOW()")
        params.append(survey_id)
        cursor.execute(f"UPDATE surveys SET {', '.join(assignments)} WHERE id=?", params)
        connection.commit()
        return jsonify({"message": "Dotazník byl uložen.", "survey": _get_survey(cursor, survey_id)})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@surveys_bp.delete("/api/admin/surveys/<int:survey_id>")
@require_permission("surveys.manage")
def admin_archive_survey(survey_id):
    """Archive instead of deleting so submitted responses remain available."""
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(
            "UPDATE surveys SET status='archived', updated_at=NOW() WHERE id=? RETURNING id",
            (survey_id,),
        )
        if not cursor.fetchone():
            return jsonify({"message": "Dotazník nebyl nalezen."}), 404
        connection.commit()
        return jsonify({"message": "Dotazník byl archivován. Odpovědi zůstaly zachované."})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@surveys_bp.post("/api/admin/surveys/<int:survey_id>/publish")
@require_permission("surveys.manage")
def admin_publish_survey(survey_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("SELECT id, starts_at, ends_at FROM surveys WHERE id=?", (survey_id,))
        survey = cursor.fetchone()
        if not survey:
            return jsonify({"message": "Dotazník nebyl nalezen."}), 404
        cursor.execute("SELECT COUNT(*) AS count FROM survey_questions WHERE survey_id=? AND is_active=TRUE", (survey_id,))
        if int(cursor.fetchone()["count"]) < 1:
            return jsonify({"message": "Před publikováním přidej alespoň jednu aktivní otázku."}), 400
        cursor.execute(
            "UPDATE surveys SET status=CASE WHEN starts_at IS NOT NULL AND starts_at > NOW() THEN 'scheduled' ELSE 'active' END, updated_at=NOW() WHERE id=?",
            (survey_id,),
        )
        connection.commit()
        return jsonify({"message": "Dotazník byl publikován nebo naplánován.", "survey": _get_survey(cursor, survey_id)})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@surveys_bp.post("/api/admin/surveys/<int:survey_id>/close")
@require_permission("surveys.manage")
def admin_close_survey(survey_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("UPDATE surveys SET status='closed', updated_at=NOW() WHERE id=? RETURNING id", (survey_id,))
        if not cursor.fetchone():
            return jsonify({"message": "Dotazník nebyl nalezen."}), 404
        connection.commit()
        return jsonify({"message": "Dotazník byl uzavřen."})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def _question_values(data, *, partial=False):
    if not isinstance(data, dict):
        raise ValueError("Neplatná data otázky.")
    values = {}
    if not partial or "title" in data:
        values["title"] = _text(data, "title", required=True, limit=4000)
    if not partial or "description" in data:
        values["description"] = _text(data, "description", limit=10000)
    if not partial or "question_type" in data:
        values["question_type"] = data.get("question_type", "single")
        if values["question_type"] not in QUESTION_TYPES:
            raise ValueError("Neznámý typ otázky.")
    if not partial or "is_required" in data:
        values["is_required"] = data.get("is_required", False)
        if not isinstance(values["is_required"], bool):
            raise ValueError("is_required musí být true nebo false.")
    if not partial or "sort_order" in data:
        try:
            values["sort_order"] = int(data.get("sort_order", 0))
        except (TypeError, ValueError):
            raise ValueError("Pořadí otázky musí být celé číslo.")
    if not partial or "settings" in data:
        values["settings"] = _json_object(data.get("settings"), "settings")
    return values


def _option_values(data):
    if not isinstance(data, dict):
        raise ValueError("Neplatná data možnosti odpovědi.")
    label = _text(data, "label", required=True, limit=2000)
    description = _text(data, "description", limit=5000)
    try:
        sort_order = int(data.get("sort_order", 0))
    except (TypeError, ValueError):
        raise ValueError("Pořadí možnosti musí být celé číslo.")
    settings = _json_object(data.get("settings"), "settings")
    return label, description, sort_order, settings


@surveys_bp.post("/api/admin/surveys/<int:survey_id>/questions")
@require_permission("surveys.manage")
def admin_create_question(survey_id):
    data = request.get_json(silent=True) or {}
    try:
        values = _question_values(data)
        options = data.get("options", [])
        if not isinstance(options, list):
            raise ValueError("Možnosti odpovědí musí být seznam.")
        parsed_options = [_option_values(option) for option in options]
        if values["question_type"] in {"single", "multiple", "media_choice"} and len(parsed_options) < 2:
            raise ValueError("Výběrová otázka musí mít alespoň dvě možnosti.")
    except ValueError as error:
        return jsonify({"message": str(error)}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("SELECT id FROM surveys WHERE id=? AND status IN ('draft','scheduled','active')", (survey_id,))
        if not cursor.fetchone():
            return jsonify({"message": "Dotazník nebyl nalezen nebo už není upravitelný."}), 404
        cursor.execute(
            """INSERT INTO survey_questions (survey_id,title,description,question_type,is_required,sort_order,settings)
               VALUES (?,?,?,?,?,?,?::jsonb) RETURNING id""",
            (survey_id, values["title"], values["description"], values["question_type"], values["is_required"],
             values["sort_order"], json.dumps(values["settings"], ensure_ascii=False)),
        )
        question_id = cursor.fetchone()["id"]
        for label, description, order, settings in parsed_options:
            cursor.execute(
                """INSERT INTO survey_options (question_id,label,description,sort_order,settings)
                   VALUES (?,?,?,?,?::jsonb)""",
                (question_id, label, description, order, json.dumps(settings, ensure_ascii=False)),
            )
        connection.commit()
        return jsonify({"message": "Otázka byla vytvořena.", "question_id": question_id}), 201
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@surveys_bp.patch("/api/admin/surveys/<int:survey_id>/questions/<int:question_id>")
@require_permission("surveys.manage")
def admin_update_question(survey_id, question_id):
    data = request.get_json(silent=True) or {}
    try:
        values = _question_values(data, partial=True)
    except ValueError as error:
        return jsonify({"message": str(error)}), 400
    if not values:
        return jsonify({"message": "Nejsou uvedeny žádné změny."}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("SELECT id FROM survey_questions WHERE id=? AND survey_id=?", (question_id, survey_id))
        if not cursor.fetchone():
            return jsonify({"message": "Otázka nebyla nalezena."}), 404
        cursor.execute("SELECT EXISTS(SELECT 1 FROM survey_answers WHERE question_id=?) AS used", (question_id,))
        used = bool(cursor.fetchone()["used"])
        if "question_type" in values:
            cursor.execute("SELECT question_type FROM survey_questions WHERE id=?", (question_id,))
            current_type = cursor.fetchone()["question_type"]
            if used and current_type != values["question_type"]:
                return jsonify({"message": "Typ otázky nelze změnit, protože už má uložené odpovědi. Vytvoř novou otázku."}), 409
            if values["question_type"] in {"single", "multiple", "media_choice"} and current_type != values["question_type"]:
                cursor.execute("SELECT COUNT(*) AS count FROM survey_options WHERE question_id=? AND is_active=TRUE", (question_id,))
                if int(cursor.fetchone()["count"]) < 2:
                    return jsonify({"message": "Nejdřív přidej alespoň dvě možnosti odpovědi."}), 400
        assignments, params = [], []
        for key, value in values.items():
            if key == "settings":
                assignments.append("settings=?::jsonb")
                params.append(json.dumps(value, ensure_ascii=False))
            else:
                assignments.append(f"{key}=?")
                params.append(value)
        assignments.append("updated_at=NOW()")
        params.extend([question_id, survey_id])
        cursor.execute(f"UPDATE survey_questions SET {', '.join(assignments)} WHERE id=? AND survey_id=?", params)
        connection.commit()
        return jsonify({"message": "Otázka byla uložena."})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@surveys_bp.delete("/api/admin/surveys/<int:survey_id>/questions/<int:question_id>")
@require_permission("surveys.manage")
def admin_deactivate_question(survey_id, question_id):
    """Deactivate a question; never cascade-delete historical answers."""
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("SELECT id FROM survey_questions WHERE id=? AND survey_id=?", (question_id, survey_id))
        if not cursor.fetchone():
            return jsonify({"message": "Otázka nebyla nalezena."}), 404
        cursor.execute("SELECT EXISTS(SELECT 1 FROM survey_answers WHERE question_id=?) AS used", (question_id,))
        if cursor.fetchone()["used"]:
            cursor.execute("UPDATE survey_questions SET is_active=FALSE, updated_at=NOW() WHERE id=?", (question_id,))
            connection.commit()
            return jsonify({"message": "Otázka byla deaktivována. Historické odpovědi zůstaly zachované."})
        cursor.execute("DELETE FROM survey_questions WHERE id=?", (question_id,))
        connection.commit()
        return jsonify({"message": "Otázka byla odstraněna."})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@surveys_bp.post("/api/admin/surveys/<int:survey_id>/questions/<int:question_id>/options")
@require_permission("surveys.manage")
def admin_create_option(survey_id, question_id):
    data = request.get_json(silent=True) or {}
    try:
        label, description, sort_order, settings = _option_values(data)
    except ValueError as error:
        return jsonify({"message": str(error)}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("SELECT id FROM survey_questions WHERE id=? AND survey_id=?", (question_id, survey_id))
        if not cursor.fetchone():
            return jsonify({"message": "Otázka nebyla nalezena."}), 404
        cursor.execute(
            """INSERT INTO survey_options (question_id,label,description,sort_order,settings)
               VALUES (?,?,?,?,?::jsonb) RETURNING id""",
            (question_id, label, description, sort_order, json.dumps(settings, ensure_ascii=False)),
        )
        option_id = cursor.fetchone()["id"]
        connection.commit()
        return jsonify({"message": "Možnost byla vytvořena.", "option_id": option_id}), 201
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@surveys_bp.patch("/api/admin/surveys/<int:survey_id>/questions/<int:question_id>/options/<int:option_id>")
@require_permission("surveys.manage")
def admin_update_option(survey_id, question_id, option_id):
    data = request.get_json(silent=True) or {}
    try:
        parsed = _option_values(data)
    except ValueError as error:
        return jsonify({"message": str(error)}), 400
    label, description, sort_order, settings = parsed
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(
            """UPDATE survey_options o SET label=?, description=?, sort_order=?, settings=?::jsonb, updated_at=NOW()
               FROM survey_questions q WHERE o.id=? AND o.question_id=q.id AND q.id=? AND q.survey_id=?
               RETURNING o.id""",
            (label, description, sort_order, json.dumps(settings, ensure_ascii=False), option_id, question_id, survey_id),
        )
        if not cursor.fetchone():
            return jsonify({"message": "Možnost odpovědi nebyla nalezena."}), 404
        connection.commit()
        return jsonify({"message": "Možnost byla uložena."})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@surveys_bp.delete("/api/admin/surveys/<int:survey_id>/questions/<int:question_id>/options/<int:option_id>")
@require_permission("surveys.manage")
def admin_deactivate_option(survey_id, question_id, option_id):
    """Deactivate used options so past selections and statistics are preserved."""
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(
            """SELECT o.id,
                      EXISTS(SELECT 1 FROM survey_answer_options ao WHERE ao.option_id=o.id) AS used
               FROM survey_options o JOIN survey_questions q ON q.id=o.question_id
               WHERE o.id=? AND q.id=? AND q.survey_id=?""",
            (option_id, question_id, survey_id),
        )
        option = cursor.fetchone()
        if not option:
            return jsonify({"message": "Možnost odpovědi nebyla nalezena."}), 404
        if option["used"]:
            cursor.execute("UPDATE survey_options SET is_active=FALSE, updated_at=NOW() WHERE id=?", (option_id,))
            connection.commit()
            return jsonify({"message": "Možnost byla deaktivována. Historické odpovědi zůstaly zachované."})
        cursor.execute("DELETE FROM survey_options WHERE id=?", (option_id,))
        connection.commit()
        return jsonify({"message": "Možnost byla odstraněna."})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


# ---------------------------------------------------------------------------
# Survey media management. Files are uploaded directly to the existing public
# Supabase media bucket through short-lived signed upload URLs.
# ---------------------------------------------------------------------------
SURVEY_MEDIA_BUCKET = "ineveryunivers-media"
MAX_SURVEY_MEDIA_SIZE = 50 * 1024 * 1024
SURVEY_MEDIA_TYPES = {
    "image": {
        ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
        ".webp": "image/webp", ".gif": "image/gif",
    },
    "video": {".mp4": "video/mp4", ".webm": "video/webm"},
    "audio": {
        ".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg",
        ".m4a": "audio/mp4",
    },
}


def _survey_storage_config():
    base = os.getenv("SUPABASE_URL", "").rstrip("/")
    api_key = os.getenv("SUPABASE_SECRET_KEY", "")
    service_role_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
    if not base or not api_key or not service_role_key:
        raise RuntimeError(
            "Supabase Storage není nakonfigurováno: zkontroluj SUPABASE_URL, "
            "SUPABASE_SECRET_KEY a SUPABASE_SERVICE_ROLE_KEY."
        )
    return base, api_key, service_role_key


@surveys_bp.post("/api/admin/surveys/media/upload")
@require_permission("surveys.manage")
def admin_survey_media_upload():
    uploaded_file = request.files.get("file")
    if uploaded_file is None:
        return jsonify({"message": "Nebyl vybrán žádný soubor."}), 400

    filename = Path(str(uploaded_file.filename or "")).name
    extension = Path(filename).suffix.lower()
    mime = str(uploaded_file.mimetype or "").lower()
    media_type = str(request.form.get("media_type", "")).lower()
    allowed = SURVEY_MEDIA_TYPES.get(media_type, {})
    if extension not in allowed or allowed[extension] != mime:
        return jsonify({"message": "Formát souboru neodpovídá zvolenému typu média."}), 400

    file_bytes = uploaded_file.read(MAX_SURVEY_MEDIA_SIZE + 1)
    if not file_bytes:
        return jsonify({"message": "Soubor je prázdný."}), 400
    if len(file_bytes) > MAX_SURVEY_MEDIA_SIZE:
        return jsonify({"message": "Soubor může mít maximálně 50 MB."}), 413

    try:
        # The Supabase secret key is used as the apikey, while the legacy
        # service-role JWT is used for the Authorization Bearer header.
        base, api_key, service_role_key = _survey_storage_config()

        storage_key = f"surveys/{media_type}/{uuid.uuid4().hex}{extension}"
        endpoint = f"{base}/storage/v1/object/{SURVEY_MEDIA_BUCKET}/{storage_key}"
        response = requests.post(
            endpoint,
            headers={
                "apikey": api_key,
                "Authorization": f"Bearer {service_role_key}",
                "Content-Type": mime,
                "x-upsert": "false",
            },
            data=file_bytes,
            timeout=60,
        )
        if not response.ok:
            current_app.logger.error(
                "Supabase survey media upload failed: status=%s response=%s",
                response.status_code,
                response.text[:2000],
            )
            return jsonify({
                "message": "Soubor se nepodařilo nahrát do úložiště.",
                "storage_status": response.status_code,
            }), 502

        public_url = f"{base}/storage/v1/object/public/{SURVEY_MEDIA_BUCKET}/{storage_key}"
        return jsonify({
            "storage_key": storage_key,
            "public_url": public_url,
            "mime_type": mime,
            "file_size": len(file_bytes),
        }), 201
    except (requests.RequestException, RuntimeError, ValueError) as exc:
        current_app.logger.error("Survey media upload setup failed: %s", str(exc))
        return jsonify({"message": str(exc) or "Chyba při nahrávání souboru."}), 502


@surveys_bp.post("/api/admin/surveys/media/upload-url")
@require_permission("surveys.manage")
def admin_survey_media_upload_url():
    data = request.get_json(silent=True) or {}
    filename = Path(str(data.get("filename", ""))).name
    extension = Path(filename).suffix.lower()
    media_type = str(data.get("media_type", "")).lower()
    mime = str(data.get("mime_type", "")).lower()
    try:
        size = int(data.get("size", 0) or 0)
    except (TypeError, ValueError):
        return jsonify({"message": "Neplatná velikost souboru."}), 400
    allowed = SURVEY_MEDIA_TYPES.get(media_type, {})
    if extension not in allowed or allowed[extension] != mime:
        return jsonify({"message": "Formát souboru neodpovídá zvolenému typu média."}), 400
    if size < 1 or size > MAX_SURVEY_MEDIA_SIZE:
        return jsonify({"message": "Soubor musí mít velikost od 1 B do 50 MB."}), 413
    try:
        base, api_key, service_role_key = _survey_storage_config()
        storage_key = f"surveys/{media_type}/{uuid.uuid4().hex}{extension}"
        endpoint = f"{base}/storage/v1/object/upload/sign/{SURVEY_MEDIA_BUCKET}/{storage_key}"
        response = requests.post(
            endpoint,
            headers={
                "Authorization": f"Bearer {service_role_key}",
                "apikey": api_key,
                "Content-Type": "application/json",
            },
            json={"upsert": False}, timeout=30,
        )
        if not response.ok:
            # Keep the provider's diagnostic in the backend log; do not expose
            # credentials or raw provider details to the browser.
            current_app.logger.error(
                "Supabase signed upload URL failed: status=%s response=%s",
                response.status_code,
                response.text[:2000],
            )
            return jsonify({
                "message": "Nepodařilo se připravit nahrání souboru.",
                "storage_status": response.status_code,
            }), 502
        payload = response.json()
        signed = payload.get("signedURL") or payload.get("signedUrl")
        token = payload.get("token")
        if not signed and not token:
            return jsonify({"message": "Úložiště nevrátilo nahrávací odkaz."}), 502
        upload_url = signed if signed and signed.startswith("http") else (f"{base}{signed}" if signed else f"{base}/storage/v1/object/upload/sign/{SURVEY_MEDIA_BUCKET}/{storage_key}?token={token}")
        public_url = f"{base}/storage/v1/object/public/{SURVEY_MEDIA_BUCKET}/{storage_key}"
        return jsonify({"upload_url": upload_url, "storage_key": storage_key, "public_url": public_url, "mime_type": mime}), 200
    except (requests.RequestException, RuntimeError, ValueError) as exc:
        return jsonify({"message": str(exc) or "Chyba při přípravě nahrávání."}), 502


@surveys_bp.post("/api/admin/surveys/media")
@require_permission("surveys.manage")
def admin_create_survey_media():
    data = request.get_json(silent=True) or {}
    media_type = str(data.get("media_type", "")).lower()
    source_type = str(data.get("source_type", "")).lower()
    placement = str(data.get("placement", "option")).lower()
    if media_type not in {"image", "video", "audio"} or source_type not in {"upload", "external_url", "embed"}:
        return jsonify({"message": "Neplatný typ média nebo zdroje."}), 400
    if placement not in {"intro", "question", "option", "thank_you"}:
        return jsonify({"message": "Neplatné umístění média."}), 400
    survey_id = data.get("survey_id")
    question_id = data.get("question_id")
    option_id = data.get("option_id")
    if sum(value is not None for value in (survey_id, question_id, option_id)) != 1:
        return jsonify({"message": "Médium musí patřit právě jednomu prvku dotazníku."}), 400
    if (placement in {"intro", "thank_you"} and survey_id is None) or (placement == "question" and question_id is None) or (placement == "option" and option_id is None):
        return jsonify({"message": "Umístění média neodpovídá cílovému prvku."}), 400
    storage_key = data.get("storage_key") if source_type == "upload" else None
    external_url = data.get("external_url") if source_type != "upload" else None
    if source_type == "upload":
        if not isinstance(storage_key, str) or not re.fullmatch(r"surveys/(image|video|audio)/[a-f0-9]{32}\.[a-z0-9]+", storage_key):
            return jsonify({"message": "Neplatná cesta nahraného souboru."}), 400
    else:
        if not isinstance(external_url, str) or len(external_url) > 2048:
            return jsonify({"message": "Zadej platnou externí adresu."}), 400
        parsed = urlparse(external_url.strip())
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            return jsonify({"message": "Externí adresa musí začínat http:// nebo https://."}), 400
        external_url = external_url.strip()
        if source_type == "embed" and not ("youtube.com" in parsed.netloc.lower() or "youtu.be" in parsed.netloc.lower()):
            return jsonify({"message": "V první verzi podporujeme vložení videí z YouTube. Ostatní adresy lze přidat jako externí odkaz."}), 400
    title = str(data.get("title", "")).strip()[:300]
    description = str(data.get("description", "")).strip()[:2000]
    mime_type = str(data.get("mime_type", "")).strip()[:120] or None
    try:
        file_size = int(data.get("file_size")) if data.get("file_size") is not None else None
        duration = int(data.get("duration_seconds")) if data.get("duration_seconds") is not None else None
    except (TypeError, ValueError):
        return jsonify({"message": "Neplatná velikost nebo délka média."}), 400
    if file_size is not None and not 0 <= file_size <= MAX_SURVEY_MEDIA_SIZE:
        return jsonify({"message": "Soubor může mít maximálně 50 MB."}), 413
    connection = get_connection()
    try:
        cursor = connection.cursor()
        if survey_id is not None:
            cursor.execute("SELECT id FROM surveys WHERE id=? AND status <> 'archived'", (survey_id,))
        elif question_id is not None:
            cursor.execute("SELECT q.id FROM survey_questions q JOIN surveys s ON s.id=q.survey_id WHERE q.id=? AND s.id=? AND s.status <> 'archived'", (question_id, data.get("owner_survey_id")))
        else:
            cursor.execute("SELECT o.id FROM survey_options o JOIN survey_questions q ON q.id=o.question_id JOIN surveys s ON s.id=q.survey_id WHERE o.id=? AND s.status <> 'archived'", (option_id,))
        if not cursor.fetchone():
            return jsonify({"message": "Cílový dotazník, otázka nebo možnost nebyly nalezeny."}), 404
        cursor.execute(
            """INSERT INTO survey_media
               (survey_id, question_id, option_id, media_type, source_type, storage_key,
                external_url, embed_provider, title, description, mime_type, file_size,
                duration_seconds, placement, sort_order)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               RETURNING id""",
            (survey_id, question_id, option_id, media_type, source_type, storage_key,
             external_url, "youtube" if source_type == "embed" else None, title, description,
             mime_type, file_size, duration, placement, int(data.get("sort_order", 0) or 0)),
        )
        media_id = cursor.fetchone()["id"]
        connection.commit()
        return jsonify({"message": "Médium bylo připojeno.", "media_id": media_id}), 201
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@surveys_bp.delete("/api/admin/surveys/media/<int:media_id>")
@require_permission("surveys.manage")
def admin_delete_survey_media(media_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("DELETE FROM survey_media WHERE id=? RETURNING id", (media_id,))
        if not cursor.fetchone():
            return jsonify({"message": "Médium nebylo nalezeno."}), 404
        connection.commit()
        return jsonify({"message": "Médium bylo odebráno z dotazníku."})
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()
