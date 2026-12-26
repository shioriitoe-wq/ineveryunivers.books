"""Beta Center: tester tasks, task submissions, follow-up messages, issues, ideas and announcements."""
from datetime import datetime, timezone
import json
from urllib.parse import urlparse

from flask import Blueprint, jsonify, request
from database.database import get_connection
from routes.user_auth import require_user
from routes.authorization import has_permission, user_roles
from routes.notifications import create_notification

beta_center_bp = Blueprint("beta_center", __name__)
QUESTION_TYPES = {"single", "multiple", "short", "long", "rating", "scale", "yesno", "media_choice"}
TASK_STATUSES = {"open", "closed"}


def _access(user_id):
    connection = get_connection()
    try:
        cursor = connection.cursor()
        roles = user_roles(cursor, user_id)
        allowed = has_permission(cursor, user_id, "beta.center.access") or bool({"owner", "admin"} & set(roles))
        return allowed, bool({"owner", "admin"} & set(roles))
    finally:
        connection.close()



def _beta_recipients(cursor):
    cursor.execute("""
        SELECT DISTINCT u.id
        FROM app_users u
        WHERE u.account_status = 'active' AND (
          EXISTS (SELECT 1 FROM app_user_roles ur JOIN app_roles r ON r.id=ur.role_id
                  JOIN app_role_permissions rp ON rp.role_id=r.id JOIN app_permissions p ON p.id=rp.permission_id
                  WHERE ur.user_id=u.id AND p.permission_key='beta.center.access')
          OR EXISTS (SELECT 1 FROM app_user_permissions up JOIN app_permissions p ON p.id=up.permission_id
                     WHERE up.user_id=u.id AND p.permission_key='beta.center.access' AND up.granted=TRUE)
        ) AND NOT EXISTS (SELECT 1 FROM app_user_permissions up JOIN app_permissions p ON p.id=up.permission_id
                          WHERE up.user_id=u.id AND p.permission_key='beta.center.access' AND up.granted=FALSE)
    """)
    return [int(row['id']) for row in cursor.fetchall()]

def _admin_recipients(cursor):
    cursor.execute("""SELECT DISTINCT u.id FROM app_users u JOIN app_user_roles ur ON ur.user_id=u.id
                     JOIN app_roles r ON r.id=ur.role_id WHERE u.account_status='active' AND r.role_key IN ('admin','owner')""")
    return [int(row['id']) for row in cursor.fetchall()]

def _notify_many(cursor, user_ids, kind, title, body, target_path='/beta'):
    for user_id in user_ids:
        create_notification(cursor, user_id, kind, title[:160], body[:900], target_path, {'source':'beta_center'})


def _serialise(rows):
    result = []
    for row in rows:
        item = dict(row)
        for key, value in item.items():
            if hasattr(value, "isoformat"):
                item[key] = value.isoformat()
        result.append(item)
    return result


def _json_value(value, fallback):
    if value is None:
        return fallback
    if isinstance(value, str):
        try:
            return json.loads(value)
        except Exception:
            return fallback
    return value


def _valid_url(value):
    if value in (None, ""):
        return ""
    if not isinstance(value, str) or len(value.strip()) > 2000:
        return None
    parsed = urlparse(value.strip())
    return value.strip() if parsed.scheme in {"http", "https"} and parsed.netloc else None


def _parse_due(value):
    if not value:
        return None
    if not isinstance(value, str):
        raise ValueError("Neplatný termín uzavření úkolu.")
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def _is_closed(task):
    due = task.get("active_until")
    if not due:
        return not bool(task.get("is_active", True))
    if isinstance(due, str):
        due = datetime.fromisoformat(due.replace("Z", "+00:00"))
    if due.tzinfo is None:
        due = due.replace(tzinfo=timezone.utc)
    return (not bool(task.get("is_active", True))) or due <= datetime.now(timezone.utc)


def _task_dict(row):
    task = dict(row)
    task["questions"] = _json_value(task.get("questions"), [])
    task["is_closed"] = _is_closed(task)
    return _serialise([task])[0]


def _admin_required():
    allowed, admin = _access(request.user_id)
    return allowed and admin


def _question_payload(items):
    if not isinstance(items, list):
        raise ValueError("Otázky musí být seznam.")
    cleaned = []
    for index, item in enumerate(items):
        if not isinstance(item, dict):
            raise ValueError("Některá otázka není platná.")
        title = str(item.get("title") or "").strip()
        kind = item.get("question_type")
        if not title or len(title) > 1000 or kind not in QUESTION_TYPES:
            raise ValueError("Zkontroluj znění a typ všech otázek.")
        options = item.get("options") or []
        if kind in {"single", "multiple", "media_choice"}:
            if not isinstance(options, list) or len(options) < 2:
                raise ValueError(f"Otázka „{title}“ potřebuje alespoň dvě možnosti.")
            if kind == "media_choice":
                normalised = []
                for option in options[:50]:
                    if isinstance(option, dict):
                        label = str(option.get("label") or "").strip()[:500]
                        media_url = _valid_url(option.get("media_url"))
                        if media_url is None: raise ValueError("Odkaz u mediální možnosti musí být platná HTTPS adresa.")
                        media_type = option.get("media_type") if option.get("media_type") in {"image", "video", "audio"} else "image"
                    else:
                        label = str(option).strip()[:500]; media_url = ""; media_type = "image"
                    if label: normalised.append({"label": label, "media_url": media_url, "media_type": media_type})
                if len(normalised) < 2: raise ValueError(f"Otázka „{title}“ potřebuje alespoň dvě možnosti.")
                options = normalised
            else:
                options = [str(x).strip()[:500] for x in options if str(x).strip()][:50]
        else:
            options = []
        settings = item.get("settings") if isinstance(item.get("settings"), dict) else {}
        cleaned.append({"id": str(item.get("id") or index + 1), "title": title,
                        "description": str(item.get("description") or "")[:4000],
                        "question_type": kind, "is_required": bool(item.get("is_required")),
                        "options": options, "settings": settings})
    return cleaned


def _answer_present(question, answer):
    if not isinstance(answer, dict):
        return False
    kind = question["question_type"]
    if kind == "single":
        return answer.get("option") in question.get("options", [])
    if kind == "media_choice":
        return answer.get("option") in [x.get("label") for x in question.get("options", []) if isinstance(x, dict)]
    if kind == "multiple":
        return isinstance(answer.get("options"), list) and bool(answer["options"]) and all(x in question.get("options", []) for x in answer["options"])
    if kind == "yesno":
        return isinstance(answer.get("value"), bool)
    if kind == "rating":
        return str(answer.get("value", "")).isdigit() and 1 <= int(answer["value"]) <= 5
    if kind == "scale":
        try:
            value = float(answer.get("value"))
            return float(question.get("settings", {}).get("min", 1)) <= value <= float(question.get("settings", {}).get("max", 10))
        except (TypeError, ValueError):
            return False
    return isinstance(answer.get("value"), str) and bool(answer["value"].strip())


@beta_center_bp.get("/api/beta/overview")
@require_user
def overview():
    allowed, admin = _access(request.user_id)
    if not allowed:
        return jsonify({"message": "K Beta centru nemáš oprávnění."}), 403
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("""SELECT t.*, EXISTS(SELECT 1 FROM beta_task_submissions s WHERE s.task_id=t.id AND s.user_id=?) AS submitted,
                          (SELECT s.status FROM beta_task_submissions s WHERE s.task_id=t.id AND s.user_id=? ORDER BY s.submitted_at DESC LIMIT 1) AS submission_status
                          FROM beta_tasks t WHERE t.is_active=TRUE ORDER BY CASE t.priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END,t.created_at DESC""", (request.user_id, request.user_id))
        tasks = [_task_dict(row) for row in cursor.fetchall()]
        cursor.execute("SELECT id,title,description,category,status,admin_reply,created_at,updated_at FROM beta_issues WHERE user_id=? ORDER BY created_at DESC LIMIT 50", (request.user_id,))
        issues = _serialise(cursor.fetchall())
        cursor.execute("SELECT id,title,description,status,created_at,updated_at FROM beta_ideas WHERE user_id=? ORDER BY created_at DESC LIMIT 50", (request.user_id,))
        ideas = _serialise(cursor.fetchall())
        cursor.execute("SELECT id,title,body,created_at FROM beta_announcements WHERE is_published=TRUE ORDER BY created_at DESC LIMIT 20")
        announcements = _serialise(cursor.fetchall())
        cursor.execute("SELECT id,notification_type,title,body,target_path,created_at,read_at FROM app_user_notifications WHERE user_id=? AND LEFT(notification_type, 5) = 'beta_' ORDER BY created_at DESC,id DESC LIMIT 20", (request.user_id,))
        activity = _serialise(cursor.fetchall())
        cursor.execute("SELECT COUNT(*) AS count FROM beta_task_submissions WHERE user_id=?", (request.user_id,))
        completed_count = int(cursor.fetchone()["count"])
        cursor.execute("SELECT COUNT(*) AS count FROM beta_issues WHERE user_id=?", (request.user_id,))
        issue_count = int(cursor.fetchone()["count"])
        cursor.execute("SELECT COUNT(*) AS count FROM beta_ideas WHERE user_id=?", (request.user_id,))
        idea_count = int(cursor.fetchone()["count"])
        cursor.execute("SELECT COUNT(*) AS count FROM beta_issues WHERE status='new'") if admin else None
        new_issues = int(cursor.fetchone()["count"]) if admin else 0
        return jsonify({"is_admin": admin, "tasks": tasks, "issues": issues, "ideas": ideas, "announcements": announcements,
                        "activity": activity, "stats": {"active_tasks": sum(1 for t in tasks if not t["is_closed"] and not t.get("submitted")),
                                  "completed_tasks": completed_count, "issues": issue_count, "ideas": idea_count, "new_issues": new_issues}})
    finally:
        connection.close()


@beta_center_bp.get("/api/beta/tasks/<int:task_id>")
@require_user
def task_detail(task_id):
    allowed, _ = _access(request.user_id)
    if not allowed:
        return jsonify({"message": "K Beta centru nemáš oprávnění."}), 403
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("SELECT * FROM beta_tasks WHERE id=? AND is_active=TRUE", (task_id,))
        row = cursor.fetchone()
        if not row:
            return jsonify({"message": "Úkol nebyl nalezen."}), 404
        task = _task_dict(row)
        cursor.execute("SELECT id,status,answers,note,external_url,submitted_at,reviewed_at FROM beta_task_submissions WHERE task_id=? AND user_id=? ORDER BY submitted_at DESC LIMIT 1", (task_id, request.user_id))
        submission = cursor.fetchone()
        if submission:
            submission = dict(submission)
            submission["answers"] = _json_value(submission.get("answers"), {})
            submission = _serialise([submission])[0]
            cursor.execute("SELECT id,sender_role,body,created_at FROM beta_task_messages WHERE submission_id=? ORDER BY created_at", (submission["id"],))
            submission["messages"] = _serialise(cursor.fetchall())
        task["submission"] = submission
        return jsonify({"task": task})
    finally:
        connection.close()


@beta_center_bp.post("/api/beta/tasks/<int:task_id>/submit")
@require_user
def submit_task(task_id):
    allowed, _ = _access(request.user_id)
    if not allowed:
        return jsonify({"message": "K Beta centru nemáš oprávnění."}), 403
    data = request.get_json(silent=True) or {}
    note = str(data.get("note") or "")
    if len(note) > 50000:
        return jsonify({"message": "Poznámka je příliš dlouhá."}), 400
    external_url = _valid_url(data.get("external_url"))
    if external_url is None:
        return jsonify({"message": "Odkaz musí být platná adresa HTTP nebo HTTPS."}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("SELECT * FROM beta_tasks WHERE id=? AND is_active=TRUE", (task_id,))
        row = cursor.fetchone()
        if not row:
            return jsonify({"message": "Úkol už není dostupný."}), 404
        task = _task_dict(row)
        if task["is_closed"]:
            return jsonify({"message": "Termín testování již vypršel. Odevzdávání je uzavřeno."}), 410
        cursor.execute("SELECT id FROM beta_task_submissions WHERE task_id=? AND user_id=?", (task_id, request.user_id))
        if cursor.fetchone():
            return jsonify({"message": "Tento úkol už máš odevzdaný."}), 409
        answers = data.get("answers") or {}
        if not isinstance(answers, dict):
            return jsonify({"message": "Odpovědi nejsou ve správném formátu."}), 400
        for question in task["questions"]:
            if question.get("is_required") and not _answer_present(question, answers.get(str(question["id"]))):
                return jsonify({"message": f"Vyplň povinnou otázku: {question['title']}"}), 400
        cursor.execute("INSERT INTO beta_task_submissions (task_id,user_id,answers,note,external_url,status) VALUES (?,?,?::jsonb,?,?, 'submitted') RETURNING id",
                       (task_id, request.user_id, json.dumps(answers, ensure_ascii=False), note, external_url))
        submission_id = cursor.fetchone()["id"]
        cursor.execute("SELECT COALESCE(display_name,username) AS name FROM app_users WHERE id=?", (request.user_id,))
        tester_name = cursor.fetchone()["name"]
        _notify_many(cursor, _admin_recipients(cursor), "beta_submission", "Nové odevzdání úkolu", f"{tester_name} odevzdal/a úkol: {task['title']}", "/sprahnikone141614")
        connection.commit()
        return jsonify({"id": submission_id, "message": "Odevzdání bylo úspěšně odesláno."}), 201
    finally:
        connection.close()


@beta_center_bp.get("/api/beta/tasks/<int:task_id>/submission")
@require_user
def get_task_submission(task_id):
    allowed, _ = _access(request.user_id)
    if not allowed:
        return jsonify({"message": "K Beta centru nemáš oprávnění."}), 403
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("SELECT s.*,u.username,u.display_name FROM beta_task_submissions s JOIN app_users u ON u.id=s.user_id WHERE s.task_id=? AND s.user_id=? ORDER BY s.submitted_at DESC LIMIT 1", (task_id, request.user_id))
        row = cursor.fetchone()
        if not row:
            return jsonify({"message": "Odevzdání nebylo nalezeno."}), 404
        submission = dict(row); submission["answers"] = _json_value(submission.get("answers"), {})
        submission = _serialise([submission])[0]
        cursor.execute("SELECT id,sender_role,body,created_at FROM beta_task_messages WHERE submission_id=? ORDER BY created_at", (submission["id"],))
        submission["messages"] = _serialise(cursor.fetchall())
        return jsonify({"submission": submission})
    finally:
        connection.close()


@beta_center_bp.post("/api/beta/submissions/<int:submission_id>/messages")
@require_user
def tester_submission_message(submission_id):
    allowed, _ = _access(request.user_id)
    if not allowed:
        return jsonify({"message": "K Beta centru nemáš oprávnění."}), 403
    body = str((request.get_json(silent=True) or {}).get("body") or "").strip()
    if not body or len(body) > 50000:
        return jsonify({"message": "Zpráva nesmí být prázdná a může mít maximálně 50 000 znaků."}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("SELECT id FROM beta_task_submissions WHERE id=? AND user_id=?", (submission_id, request.user_id))
        if not cursor.fetchone():
            return jsonify({"message": "Odevzdání nebylo nalezeno."}), 404
        cursor.execute("INSERT INTO beta_task_messages (submission_id,sender_id,sender_role,body) VALUES (?,?, 'tester',?) RETURNING id", (submission_id, request.user_id, body))
        message_id = cursor.fetchone()["id"]
        cursor.execute("UPDATE beta_task_submissions SET status='submitted' WHERE id=? AND status='needs_info'", (submission_id,))
        _notify_many(cursor, _admin_recipients(cursor), "beta_message", "Nová odpověď beta testera", "Tester doplnil informace k odevzdanému úkolu.", "/sprahnikone141614")
        connection.commit()
        return jsonify({"id": message_id, "message": "Zpráva byla odeslána."}), 201
    finally:
        connection.close()


@beta_center_bp.post("/api/beta/issues")
@require_user
def create_issue():
    allowed, _ = _access(request.user_id)
    if not allowed: return jsonify({"message": "K Beta centru nemáš oprávnění."}), 403
    data = request.get_json(silent=True) or {}; title = str(data.get("title") or "").strip(); description = str(data.get("description") or "")
    if not title or len(title) > 180 or not description.strip() or len(description) > 50000: return jsonify({"message": "Vyplň název a popis hlášení."}), 400
    category = data.get("category") if data.get("category") in {"books", "music", "videos", "community", "account", "mobile", "other"} else "other"
    connection = get_connection()
    try:
        cursor = connection.cursor(); cursor.execute("INSERT INTO beta_issues (user_id,title,description,category) VALUES (?,?,?,?) RETURNING id", (request.user_id,title,description,category)); issue_id = cursor.fetchone()["id"]
        _notify_many(cursor, _admin_recipients(cursor), "beta_issue", "Nové hlášení od beta testera", title, "/sprahnikone141614")
        connection.commit()
        return jsonify({"id": issue_id, "message": "Hlášení bylo odesláno."}), 201
    finally: connection.close()


@beta_center_bp.post("/api/beta/ideas")
@require_user
def create_idea():
    allowed, _ = _access(request.user_id)
    if not allowed: return jsonify({"message": "K Beta centru nemáš oprávnění."}), 403
    data = request.get_json(silent=True) or {}; title = str(data.get("title") or "").strip(); description = str(data.get("description") or "")
    if not title or len(title) > 180 or not description.strip() or len(description) > 50000: return jsonify({"message": "Vyplň název a popis nápadu."}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor(); cursor.execute("INSERT INTO beta_ideas (user_id,title,description) VALUES (?,?,?) RETURNING id", (request.user_id,title,description)); idea_id = cursor.fetchone()["id"]
        _notify_many(cursor, _admin_recipients(cursor), "beta_idea", "Nový nápad od beta testera", title, "/sprahnikone141614")
        connection.commit()
        return jsonify({"id": idea_id, "message": "Nápad byl odeslán."}), 201
    finally: connection.close()


@beta_center_bp.get("/api/beta/admin/overview")
@require_user
def admin_overview():
    if not _admin_required(): return jsonify({"message": "Tuto část může spravovat pouze administrátor."}), 403
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("SELECT * FROM beta_tasks ORDER BY created_at DESC")
        tasks = [_task_dict(row) for row in cursor.fetchall()]
        cursor.execute("SELECT COUNT(*) AS count FROM beta_task_submissions WHERE status IN ('submitted','needs_info')"); pending = int(cursor.fetchone()["count"])
        cursor.execute("SELECT COUNT(*) AS count FROM beta_task_submissions"); submitted = int(cursor.fetchone()["count"])
        cursor.execute("SELECT id,title,body,created_at FROM beta_announcements WHERE is_published=TRUE ORDER BY created_at DESC LIMIT 20")
        announcements = _serialise(cursor.fetchall())
        return jsonify({"tasks": tasks, "announcements": announcements, "stats": {"pending_submissions": pending, "submissions": submitted}})
    finally: connection.close()


@beta_center_bp.post("/api/beta/admin/tasks")
@require_user
def create_task():
    if not _admin_required(): return jsonify({"message": "Tuto část může spravovat pouze administrátor."}), 403
    data = request.get_json(silent=True) or {}; title = str(data.get("title") or "").strip(); description = str(data.get("description") or "")
    if not title or len(title) > 180 or not description.strip() or len(description) > 50000: return jsonify({"message": "Vyplň název a zadání úkolu."}), 400
    priority = data.get("priority", "normal") if data.get("priority") in {"low", "normal", "high"} else "normal"
    url = _valid_url(data.get("external_url"))
    if url is None: return jsonify({"message": "Odkaz musí být platná adresa HTTP nebo HTTPS."}), 400
    try: due = _parse_due(data.get("active_until"))
    except ValueError as exc: return jsonify({"message": str(exc)}), 400
    if due is None: return jsonify({"message": "Nastav datum a čas ukončení testování."}), 400
    if due <= datetime.now(timezone.utc): return jsonify({"message": "Termín ukončení musí být v budoucnosti."}), 400
    try: questions = _question_payload(data.get("questions") or [])
    except ValueError as exc: return jsonify({"message": str(exc)}), 400
    if not questions: return jsonify({"message": "Přidej alespoň jednu otázku do dotazníku k úkolu."}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("INSERT INTO beta_tasks (title,description,category,priority,created_by,external_url,active_until,questions) VALUES (?,?,?,?,?,?,?,?::jsonb) RETURNING id",
                       (title,description,str(data.get("category") or "other")[:40],priority,request.user_id,url,due,json.dumps(questions,ensure_ascii=False)))
        task_id = cursor.fetchone()["id"]
        _notify_many(cursor, _beta_recipients(cursor), "beta_task", "Nový testovací úkol", title, "/sprahnikone141614/beta")
        connection.commit()
        return jsonify({"id": task_id, "message": "Testovací úkol byl vytvořen."}), 201
    finally: connection.close()


@beta_center_bp.patch("/api/beta/admin/tasks/<int:task_id>")
@require_user
def update_task(task_id):
    if not _admin_required(): return jsonify({"message": "Tuto část může spravovat pouze administrátor."}), 403
    data = request.get_json(silent=True) or {}
    try:
        due = _parse_due(data.get("active_until")) if "active_until" in data else None
        questions = _question_payload(data.get("questions")) if "questions" in data else None
    except ValueError as exc: return jsonify({"message": str(exc)}), 400
    url = _valid_url(data.get("external_url")) if "external_url" in data else ""
    if url is None: return jsonify({"message": "Odkaz musí být platná adresa HTTP nebo HTTPS."}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor(); cursor.execute("SELECT id FROM beta_tasks WHERE id=?", (task_id,))
        if not cursor.fetchone(): return jsonify({"message": "Úkol nebyl nalezen."}), 404
        fields = []; values = []
        for key in ("title", "description", "category", "priority", "is_active"):
            if key in data: fields.append(f"{key}=?"); values.append(data[key])
        if "active_until" in data: fields.append("active_until=?"); values.append(due)
        if "external_url" in data: fields.append("external_url=?"); values.append(url)
        if questions is not None: fields.append("questions=?::jsonb"); values.append(json.dumps(questions,ensure_ascii=False))
        fields.append("updated_at=NOW()"); values.append(task_id)
        cursor.execute(f"UPDATE beta_tasks SET {', '.join(fields)} WHERE id=?", tuple(values))
        _notify_many(cursor, _beta_recipients(cursor), "beta_task_updated", "Aktualizace testovacího úkolu", "Administrátor upravil zadání nebo dotazník testovacího úkolu.", "/sprahnikone141614/beta")
        connection.commit()
        return jsonify({"message": "Úkol byl aktualizován."})
    finally: connection.close()


@beta_center_bp.get("/api/beta/admin/submissions")
@require_user
def admin_submissions():
    if not _admin_required(): return jsonify({"message": "Tuto část může spravovat pouze administrátor."}), 403
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("""SELECT s.*,t.title AS task_title,t.questions,u.username,u.display_name
                          FROM beta_task_submissions s JOIN beta_tasks t ON t.id=s.task_id JOIN app_users u ON u.id=s.user_id
                          ORDER BY s.submitted_at DESC""")
        submissions = []
        for row in cursor.fetchall():
            item = dict(row); item["answers"] = _json_value(item.get("answers"), {}); item["questions"] = _json_value(item.get("questions"), [])
            item = _serialise([item])[0]
            cursor.execute("SELECT id,sender_role,body,created_at FROM beta_task_messages WHERE submission_id=? ORDER BY created_at", (item["id"],))
            item["messages"] = _serialise(cursor.fetchall()); submissions.append(item)
        return jsonify({"submissions": submissions})
    finally: connection.close()


@beta_center_bp.post("/api/beta/admin/submissions/<int:submission_id>/messages")
@require_user
def admin_submission_message(submission_id):
    if not _admin_required(): return jsonify({"message": "Tuto část může spravovat pouze administrátor."}), 403
    data = request.get_json(silent=True) or {}; body = str(data.get("body") or "").strip(); status = data.get("status")
    if not body or len(body) > 50000: return jsonify({"message": "Zpráva nesmí být prázdná."}), 400
    if status not in {None, "needs_info", "approved", "submitted"}: return jsonify({"message": "Neplatný stav odevzdání."}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor(); cursor.execute("SELECT id,user_id FROM beta_task_submissions WHERE id=?", (submission_id,))
        submission_row = cursor.fetchone()
        if not submission_row: return jsonify({"message": "Odevzdání nebylo nalezeno."}), 404
        cursor.execute("INSERT INTO beta_task_messages (submission_id,sender_id,sender_role,body) VALUES (?,?, 'admin',?) RETURNING id", (submission_id,request.user_id,body))
        message_id = cursor.fetchone()["id"]
        if status: cursor.execute("UPDATE beta_task_submissions SET status=?,reviewed_at=CASE WHEN ?='approved' THEN NOW() ELSE reviewed_at END WHERE id=?", (status,status,submission_id))
        create_notification(cursor, submission_row['user_id'], "beta_reply", "Nová zpráva k tvému testování", body[:900], "/sprahnikone141614/beta", {"submission_id": submission_id})
        connection.commit(); return jsonify({"id": message_id, "message": "Zpráva byla odeslána."}), 201
    finally: connection.close()


@beta_center_bp.get("/api/beta/admin/issues")
@require_user
def admin_issues():
    if not _admin_required(): return jsonify({"message": "Tuto část může spravovat pouze administrátor."}), 403
    connection = get_connection()
    try:
        cursor = connection.cursor(); cursor.execute("SELECT i.id,i.title,i.description,i.category,i.status,i.admin_reply,i.created_at,u.username,u.display_name FROM beta_issues i JOIN app_users u ON u.id=i.user_id ORDER BY i.created_at DESC")
        return jsonify({"issues": _serialise(cursor.fetchall())})
    finally: connection.close()


@beta_center_bp.patch("/api/beta/admin/issues/<int:issue_id>")
@require_user
def update_issue(issue_id):
    if not _admin_required(): return jsonify({"message": "Tuto část může spravovat pouze administrátor."}), 403
    data = request.get_json(silent=True) or {}; status = data.get("status")
    if status not in {"new", "reviewing", "in_progress", "fixed", "rejected"}: return jsonify({"message": "Neplatný stav hlášení."}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor(); cursor.execute("UPDATE beta_issues SET status=?,admin_reply=?,updated_at=NOW() WHERE id=? RETURNING user_id", (status,str(data.get("admin_reply") or "")[:50000],issue_id))
        row=cursor.fetchone()
        if not row: return jsonify({"message": "Hlášení nebylo nalezeno."}), 404
        create_notification(cursor,row['user_id'],"beta_issue_update","Aktualizace tvého hlášení",f"Stav hlášení: {status}","/sprahnikone141614/beta")
        connection.commit(); return jsonify({"message": "Hlášení bylo aktualizováno."})
    finally: connection.close()


@beta_center_bp.get("/api/beta/admin/ideas")
@require_user
def admin_ideas():
    if not _admin_required(): return jsonify({"message": "Tuto část může spravovat pouze administrátor."}), 403
    connection = get_connection()
    try:
        cursor = connection.cursor(); cursor.execute("SELECT i.id,i.title,i.description,i.status,i.created_at,u.username,u.display_name FROM beta_ideas i JOIN app_users u ON u.id=i.user_id ORDER BY i.created_at DESC")
        return jsonify({"ideas": _serialise(cursor.fetchall())})
    finally: connection.close()


@beta_center_bp.patch("/api/beta/admin/ideas/<int:idea_id>")
@require_user
def update_idea(idea_id):
    if not _admin_required(): return jsonify({"message": "Tuto část může spravovat pouze administrátor."}), 403
    status = (request.get_json(silent=True) or {}).get("status")
    if status not in {"new", "considering", "planned", "implemented", "declined"}: return jsonify({"message": "Neplatný stav nápadu."}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor(); cursor.execute("UPDATE beta_ideas SET status=?,updated_at=NOW() WHERE id=? RETURNING user_id", (status,idea_id))
        row=cursor.fetchone()
        if not row: return jsonify({"message": "Nápad nebyl nalezen."}), 404
        create_notification(cursor,row['user_id'],"beta_idea_update","Aktualizace tvého nápadu",f"Stav nápadu: {status}","/sprahnikone141614/beta")
        connection.commit(); return jsonify({"message": "Stav nápadu byl aktualizován."})
    finally: connection.close()


@beta_center_bp.post("/api/beta/admin/announcements")
@require_user
def create_announcement():
    if not _admin_required(): return jsonify({"message": "Tuto část může spravovat pouze administrátor."}), 403
    data = request.get_json(silent=True) or {}; title = str(data.get("title") or "").strip(); body = str(data.get("body") or "")
    if not title or not body.strip(): return jsonify({"message": "Vyplň nadpis a text oznámení."}), 400
    connection = get_connection()
    try:
        cursor = connection.cursor(); cursor.execute("INSERT INTO beta_announcements (title,body,created_by) VALUES (?,?,?) RETURNING id", (title[:180],body[:50000],request.user_id)); item_id = cursor.fetchone()["id"]
        _notify_many(cursor, _beta_recipients(cursor), "beta_announcement", "Novinka v Beta centru", title, "/sprahnikone141614/beta")
        connection.commit()
        return jsonify({"id": item_id, "message": "Oznámení bylo zveřejněno."}), 201
    finally: connection.close()


@beta_center_bp.patch("/api/beta/submissions/<int:submission_id>")
@require_user
def tester_update_submission(submission_id):
    allowed, _ = _access(request.user_id)
    if not allowed: return jsonify({"message":"K Beta centru nemáš oprávnění."}),403
    data=request.get_json(silent=True) or {}; answers=data.get("answers") or {}; note=str(data.get("note") or "")
    url=_valid_url(data.get("external_url"))
    if not isinstance(answers,dict) or len(note)>50000 or url is None: return jsonify({"message":"Zkontroluj odpovědi, poznámku a odkaz."}),400
    connection=get_connection()
    try:
        cursor=connection.cursor(); cursor.execute("SELECT s.task_id,t.questions,t.active_until FROM beta_task_submissions s JOIN beta_tasks t ON t.id=s.task_id WHERE s.id=? AND s.user_id=?",(submission_id,request.user_id)); row=cursor.fetchone()
        if not row: return jsonify({"message":"Odevzdání nebylo nalezeno."}),404
        if row['active_until'] and row['active_until'] <= datetime.now(timezone.utc): return jsonify({"message":"Termín testování již vypršel; odpovědi už nelze upravit."}),410
        questions=_json_value(row['questions'],[])
        for q in questions:
            if q.get('is_required') and not _answer_present(q,answers.get(str(q['id']))): return jsonify({"message":f"Vyplň povinnou otázku: {q['title']}"}),400
        cursor.execute("UPDATE beta_task_submissions SET answers=?::jsonb,note=?,external_url=?,updated_at=NOW() WHERE id=?",(json.dumps(answers,ensure_ascii=False),note,url,submission_id))
        _notify_many(cursor,_admin_recipients(cursor),"beta_submission_edit","Upravené odevzdání beta testera","Tester upravil/a již odevzdané odpovědi.","/sprahnikone141614")
        connection.commit(); return jsonify({"message":"Odevzdání bylo upraveno."})
    finally: connection.close()

@beta_center_bp.delete("/api/beta/submissions/<int:submission_id>")
@require_user
def tester_delete_submission(submission_id):
    allowed,_=_access(request.user_id)
    if not allowed: return jsonify({"message":"K Beta centru nemáš oprávnění."}),403
    connection=get_connection()
    try:
        cursor=connection.cursor(); cursor.execute("SELECT s.id,t.active_until FROM beta_task_submissions s JOIN beta_tasks t ON t.id=s.task_id WHERE s.id=? AND s.user_id=?",(submission_id,request.user_id)); row=cursor.fetchone()
        if not row: return jsonify({"message":"Odevzdání nebylo nalezeno."}),404
        if row['active_until'] and row['active_until'] <= datetime.now(timezone.utc): return jsonify({"message":"Po uzavření testování už odevzdání nelze smazat."}),410
        cursor.execute("DELETE FROM beta_task_submissions WHERE id=?",(submission_id,)); _notify_many(cursor,_admin_recipients(cursor),"beta_submission_deleted","Tester smazal odevzdání","Beta tester odstranil/a své odevzdání úkolu.","/sprahnikone141614"); connection.commit(); return jsonify({"message":"Odevzdání bylo smazáno. Úkol můžeš znovu vyplnit."})
    finally: connection.close()

@beta_center_bp.patch("/api/beta/admin/submissions/<int:submission_id>")
@require_user
def admin_update_submission(submission_id):
    if not _admin_required(): return jsonify({"message":"Tuto část může spravovat pouze administrátor."}),403
    data=request.get_json(silent=True) or {}; answers=data.get('answers') or {}; note=str(data.get('note') or ''); url=_valid_url(data.get('external_url'))
    if not isinstance(answers,dict) or len(note)>50000 or url is None: return jsonify({"message":"Zkontroluj odpovědi, poznámku a odkaz."}),400
    connection=get_connection()
    try:
        cursor=connection.cursor(); cursor.execute("UPDATE beta_task_submissions SET answers=?::jsonb,note=?,external_url=?,updated_at=NOW() WHERE id=? RETURNING user_id",(json.dumps(answers,ensure_ascii=False),note,url,submission_id)); row=cursor.fetchone()
        if not row: return jsonify({"message":"Odevzdání nebylo nalezeno."}),404
        create_notification(cursor,row['user_id'],"beta_submission_edit","Administrátor upravil tvoje odevzdání","Administrátor upravil údaje u tvého testovacího úkolu.","/sprahnikone141614/beta",{"submission_id":submission_id})
        connection.commit(); return jsonify({"message":"Odpovědi byly upraveny."})
    finally: connection.close()

@beta_center_bp.delete("/api/beta/admin/submissions/<int:submission_id>")
@require_user
def admin_delete_submission(submission_id):
    if not _admin_required(): return jsonify({"message":"Tuto část může spravovat pouze administrátor."}),403
    connection=get_connection()
    try:
        cursor=connection.cursor(); cursor.execute("DELETE FROM beta_task_submissions WHERE id=? RETURNING user_id",(submission_id,)); row=cursor.fetchone()
        if not row: return jsonify({"message":"Odevzdání nebylo nalezeno."}),404
        create_notification(cursor,row['user_id'],"beta_submission_deleted","Odevzdání bylo odstraněno","Administrátor odstranil tvoje odevzdání testovacího úkolu.","/sprahnikone141614/beta")
        connection.commit(); return jsonify({"message":"Odevzdání bylo smazáno."})
    finally: connection.close()

@beta_center_bp.delete("/api/beta/admin/tasks/<int:task_id>")
@require_user
def admin_delete_task(task_id):
    if not _admin_required(): return jsonify({"message":"Tuto část může spravovat pouze administrátor."}),403
    connection=get_connection()
    try:
        cursor=connection.cursor(); cursor.execute("DELETE FROM beta_tasks WHERE id=? RETURNING title",(task_id,)); row=cursor.fetchone()
        if not row: return jsonify({"message":"Úkol nebyl nalezen."}),404
        _notify_many(cursor,_beta_recipients(cursor),"beta_task_deleted","Testovací úkol byl odstraněn",row['title'],"/sprahnikone141614/beta")
        connection.commit(); return jsonify({"message":"Úkol byl smazán včetně navázaných odevzdání."})
    finally: connection.close()

@beta_center_bp.patch("/api/beta/issues/<int:issue_id>")
@require_user
def tester_update_issue(issue_id):
    allowed,_=_access(request.user_id)
    if not allowed: return jsonify({"message":"K Beta centru nemáš oprávnění."}),403
    data=request.get_json(silent=True) or {}; title=str(data.get('title') or '').strip(); description=str(data.get('description') or '')
    if not title or not description.strip(): return jsonify({"message":"Vyplň název a popis."}),400
    connection=get_connection()
    try:
        cursor=connection.cursor(); cursor.execute("UPDATE beta_issues SET title=?,description=?,updated_at=NOW() WHERE id=? AND user_id=? AND status='new' RETURNING id",(title[:180],description[:50000],issue_id,request.user_id))
        if not cursor.fetchone(): return jsonify({"message":"Hlášení nenalezeno nebo již bylo převzato ke kontrole."}),404
        _notify_many(cursor,_admin_recipients(cursor),"beta_issue_edit","Upravené hlášení beta testera",title,"/sprahnikone141614"); connection.commit(); return jsonify({"message":"Hlášení bylo upraveno."})
    finally: connection.close()

@beta_center_bp.delete("/api/beta/issues/<int:issue_id>")
@require_user
def tester_delete_issue(issue_id):
    allowed,_=_access(request.user_id)
    if not allowed: return jsonify({"message":"K Beta centru nemáš oprávnění."}),403
    connection=get_connection()
    try:
        cursor=connection.cursor(); cursor.execute("DELETE FROM beta_issues WHERE id=? AND user_id=? AND status='new' RETURNING id",(issue_id,request.user_id))
        if not cursor.fetchone(): return jsonify({"message":"Hlášení nenalezeno nebo již bylo převzato ke kontrole."}),404
        _notify_many(cursor,_admin_recipients(cursor),"beta_issue_deleted","Tester odstranil hlášení","Beta tester odstranil/a své hlášení.","/sprahnikone141614"); connection.commit(); return jsonify({"message":"Hlášení bylo smazáno."})
    finally: connection.close()

@beta_center_bp.patch("/api/beta/ideas/<int:idea_id>")
@require_user
def tester_update_idea(idea_id):
    allowed,_=_access(request.user_id)
    if not allowed: return jsonify({"message":"K Beta centru nemáš oprávnění."}),403
    data=request.get_json(silent=True) or {}; title=str(data.get('title') or '').strip(); description=str(data.get('description') or '')
    if not title or not description.strip(): return jsonify({"message":"Vyplň název a popis."}),400
    connection=get_connection()
    try:
        cursor=connection.cursor(); cursor.execute("UPDATE beta_ideas SET title=?,description=?,updated_at=NOW() WHERE id=? AND user_id=? AND status='new' RETURNING id",(title[:180],description[:50000],idea_id,request.user_id))
        if not cursor.fetchone(): return jsonify({"message":"Nápad nenalezen nebo již byl posouzen."}),404
        _notify_many(cursor,_admin_recipients(cursor),"beta_idea_edit","Upravený nápad beta testera",title,"/sprahnikone141614"); connection.commit(); return jsonify({"message":"Nápad byl upraven."})
    finally: connection.close()

@beta_center_bp.delete("/api/beta/ideas/<int:idea_id>")
@require_user
def tester_delete_idea(idea_id):
    allowed,_=_access(request.user_id)
    if not allowed: return jsonify({"message":"K Beta centru nemáš oprávnění."}),403
    connection=get_connection()
    try:
        cursor=connection.cursor(); cursor.execute("DELETE FROM beta_ideas WHERE id=? AND user_id=? AND status='new' RETURNING id",(idea_id,request.user_id))
        if not cursor.fetchone(): return jsonify({"message":"Nápad nenalezen nebo již byl posouzen."}),404
        _notify_many(cursor,_admin_recipients(cursor),"beta_idea_deleted","Tester odstranil nápad","Beta tester odstranil/a svůj nápad.","/sprahnikone141614"); connection.commit(); return jsonify({"message":"Nápad byl smazán."})
    finally: connection.close()

@beta_center_bp.delete("/api/beta/admin/issues/<int:issue_id>")
@require_user
def admin_delete_issue(issue_id):
    if not _admin_required(): return jsonify({"message":"Pouze administrátor."}),403
    connection=get_connection()
    try:
        cursor=connection.cursor(); cursor.execute("DELETE FROM beta_issues WHERE id=? RETURNING user_id",(issue_id,)); row=cursor.fetchone()
        if not row: return jsonify({"message":"Hlášení nebylo nalezeno."}),404
        create_notification(cursor,row['user_id'],"beta_issue_deleted","Hlášení bylo odstraněno","Administrátor odstranil tvoje hlášení.","/sprahnikone141614/beta"); connection.commit(); return jsonify({"message":"Hlášení bylo smazáno."})
    finally: connection.close()

@beta_center_bp.delete("/api/beta/admin/ideas/<int:idea_id>")
@require_user
def admin_delete_idea(idea_id):
    if not _admin_required(): return jsonify({"message":"Pouze administrátor."}),403
    connection=get_connection()
    try:
        cursor=connection.cursor(); cursor.execute("DELETE FROM beta_ideas WHERE id=? RETURNING user_id",(idea_id,)); row=cursor.fetchone()
        if not row: return jsonify({"message":"Nápad nebyl nalezen."}),404
        create_notification(cursor,row['user_id'],"beta_idea_deleted","Nápad byl odstraněn","Administrátor odstranil tvůj nápad.","/sprahnikone141614/beta"); connection.commit(); return jsonify({"message":"Nápad byl smazán."})
    finally: connection.close()

@beta_center_bp.patch("/api/beta/admin/announcements/<int:item_id>")
@require_user
def update_announcement(item_id):
    if not _admin_required(): return jsonify({"message":"Pouze administrátor."}),403
    data=request.get_json(silent=True) or {}; title=str(data.get('title') or '').strip(); body=str(data.get('body') or '')
    if not title or not body.strip(): return jsonify({"message":"Vyplň nadpis a text oznámení."}),400
    connection=get_connection()
    try:
        cursor=connection.cursor(); cursor.execute("UPDATE beta_announcements SET title=?,body=? WHERE id=? RETURNING id",(title[:180],body[:50000],item_id))
        if not cursor.fetchone(): return jsonify({"message":"Oznámení nebylo nalezeno."}),404
        _notify_many(cursor,_beta_recipients(cursor),"beta_announcement_edit","Upravené oznámení v Beta centru",title,"/sprahnikone141614/beta")
        connection.commit(); return jsonify({"message":"Oznámení bylo upraveno."})
    finally: connection.close()

@beta_center_bp.delete("/api/beta/admin/announcements/<int:item_id>")
@require_user
def delete_announcement(item_id):
    if not _admin_required(): return jsonify({"message":"Pouze administrátor."}),403
    connection=get_connection()
    try:
        cursor=connection.cursor(); cursor.execute("DELETE FROM beta_announcements WHERE id=? RETURNING title",(item_id,)); row=cursor.fetchone()
        if not row: return jsonify({"message":"Oznámení nebylo nalezeno."}),404
        _notify_many(cursor,_beta_recipients(cursor),"beta_announcement_deleted","Oznámení bylo odstraněno",row['title'],"/sprahnikone141614/beta")
        connection.commit(); return jsonify({"message":"Oznámení bylo smazáno."})
    finally: connection.close()


# ---------------------------------------------------------------------------
# Uživatelské podněty (oddělené od interních beta hlášení a nápadů)
# ---------------------------------------------------------------------------
USER_FEEDBACK_STATUSES = {
    "issue": {"new", "reviewing", "waiting_user", "in_progress", "resolved", "rejected"},
    "idea": {"new", "reviewing", "waiting_user", "in_progress", "resolved", "rejected", "planned"},
}


def _feedback_detail(cursor, ticket_id, user_id=None):
    query = """
        SELECT f.*, u.username, COALESCE(NULLIF(u.display_name,''),u.username) AS display_name
        FROM beta_user_feedback f JOIN app_users u ON u.id=f.user_id
        WHERE f.id=?
    """
    params = [ticket_id]
    if user_id is not None:
        query += " AND f.user_id=?"
        params.append(user_id)
    cursor.execute(query, tuple(params))
    ticket = cursor.fetchone()
    if not ticket:
        return None
    item = dict(ticket)
    cursor.execute("""
        SELECT m.id,m.author_id,m.body_html,m.created_at,
               COALESCE(NULLIF(u.display_name,''),u.username) AS author_name,
               CASE WHEN m.author_id=f.user_id THEN 'user' ELSE 'admin' END AS author_role
        FROM beta_user_feedback_messages m
        JOIN beta_user_feedback f ON f.id=m.feedback_id
        JOIN app_users u ON u.id=m.author_id
        WHERE m.feedback_id=? ORDER BY m.created_at,m.id
    """, (ticket_id,))
    item["messages"] = _serialise(cursor.fetchall())
    return _serialise([item])[0]


@beta_center_bp.get("/api/user-feedback")
@require_user
def user_feedback_list():
    connection = get_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("""
            SELECT id,kind,title,category,status,direct_url,created_at,updated_at
            FROM beta_user_feedback WHERE user_id=? ORDER BY updated_at DESC,id DESC
        """, (request.user_id,))
        return jsonify({"tickets": _serialise(cursor.fetchall())})
    finally:
        connection.close()


@beta_center_bp.get("/api/user-feedback/<int:ticket_id>")
@require_user
def user_feedback_detail(ticket_id):
    connection = get_connection()
    try:
        item = _feedback_detail(connection.cursor(), ticket_id, request.user_id)
        if not item:
            return jsonify({"message":"Podnět nebyl nalezen."}),404
        return jsonify({"ticket":item})
    finally:
        connection.close()


@beta_center_bp.post("/api/user-feedback")
@require_user
def user_feedback_create():
    data=request.get_json(silent=True) or {}
    kind=data.get("kind")
    title=str(data.get("title") or "").strip()
    body=str(data.get("body_html") or "")
    category=str(data.get("category") or "other").strip()[:80]
    direct_url=_valid_url(data.get("direct_url"))
    if kind not in USER_FEEDBACK_STATUSES or not title or len(title)>180 or not body.strip() or len(body)>100000 or direct_url is None:
        return jsonify({"message":"Vyplň typ, název a popis podnětu. Zkontroluj také přímý odkaz."}),400
    connection=get_connection()
    try:
        cursor=connection.cursor()
        cursor.execute("""
            INSERT INTO beta_user_feedback(user_id,kind,title,category,body_html,direct_url,status)
            VALUES(?,?,?,?,?,?,'new') RETURNING id
        """,(request.user_id,kind,title,category,body,direct_url))
        ticket_id=cursor.fetchone()["id"]
        for admin_id in _admin_recipients(cursor):
            create_notification(cursor,admin_id,"user_feedback_new",
                "Nový uživatelský podnět",title,
                "/sprahnikone141614/beta",{"feedback_id":ticket_id,"kind":kind})
        connection.commit()
        return jsonify({"message":"Podnět byl odeslán administraci.","id":ticket_id}),201
    finally:
        connection.close()


@beta_center_bp.patch("/api/user-feedback/<int:ticket_id>")
@require_user
def user_feedback_update(ticket_id):
    data=request.get_json(silent=True) or {}
    title=str(data.get("title") or "").strip()
    body=str(data.get("body_html") or "")
    direct_url=_valid_url(data.get("direct_url"))
    if not title or len(title)>180 or not body.strip() or len(body)>100000 or direct_url is None:
        return jsonify({"message":"Zkontroluj název, popis a přímý odkaz."}),400
    connection=get_connection()
    try:
        cursor=connection.cursor()
        cursor.execute("""
            UPDATE beta_user_feedback SET title=?,body_html=?,direct_url=?,updated_at=NOW()
            WHERE id=? AND user_id=? AND status='new' RETURNING id
        """,(title,body,direct_url,ticket_id,request.user_id))
        if not cursor.fetchone():
            return jsonify({"message":"Podnět nebyl nalezen nebo už jej administrace začala řešit."}),404
        for admin_id in _admin_recipients(cursor):
            create_notification(cursor,admin_id,"user_feedback_updated","Upravený uživatelský podnět",title,
                "/sprahnikone141614/beta",{"feedback_id":ticket_id})
        connection.commit()
        return jsonify({"message":"Podnět byl upraven."})
    finally:
        connection.close()


@beta_center_bp.delete("/api/user-feedback/<int:ticket_id>")
@require_user
def user_feedback_delete(ticket_id):
    connection=get_connection()
    try:
        cursor=connection.cursor()
        cursor.execute("DELETE FROM beta_user_feedback WHERE id=? AND user_id=? AND status='new' RETURNING id",(ticket_id,request.user_id))
        if not cursor.fetchone():
            return jsonify({"message":"Podnět nebyl nalezen nebo už jej administrace začala řešit."}),404
        for admin_id in _admin_recipients(cursor):
            create_notification(cursor,admin_id,"user_feedback_deleted","Uživatelský podnět byl odstraněn","Uživatel odstranil svůj podnět.","/sprahnikone141614/beta")
        connection.commit()
        return jsonify({"message":"Podnět byl smazán."})
    finally:
        connection.close()


@beta_center_bp.post("/api/user-feedback/<int:ticket_id>/messages")
@require_user
def user_feedback_user_message(ticket_id):
    data=request.get_json(silent=True) or {}
    body=str(data.get("body_html") or "")
    if not body.strip() or len(body)>100000:
        return jsonify({"message":"Napiš zprávu."}),400
    connection=get_connection()
    try:
        cursor=connection.cursor()
        cursor.execute("SELECT id,title FROM beta_user_feedback WHERE id=? AND user_id=?",(ticket_id,request.user_id))
        ticket=cursor.fetchone()
        if not ticket: return jsonify({"message":"Podnět nebyl nalezen."}),404
        cursor.execute("INSERT INTO beta_user_feedback_messages(feedback_id,author_id,body_html) VALUES(?,?,?)",(ticket_id,request.user_id,body))
        cursor.execute("UPDATE beta_user_feedback SET updated_at=NOW() WHERE id=?",(ticket_id,))
        for admin_id in _admin_recipients(cursor):
            create_notification(cursor,admin_id,"user_feedback_message","Nová zpráva k uživatelskému podnětu",ticket["title"],
                "/sprahnikone141614/beta",{"feedback_id":ticket_id})
        connection.commit()
        return jsonify({"message":"Zpráva byla odeslána."}),201
    finally:
        connection.close()


@beta_center_bp.get("/api/beta/admin/user-feedback")
@require_user
def admin_user_feedback_list():
    if not _admin_required(): return jsonify({"message":"Pouze administrátor."}),403
    kind=request.args.get("kind")
    if kind not in USER_FEEDBACK_STATUSES: return jsonify({"message":"Neplatný typ podnětu."}),400
    connection=get_connection()
    try:
        cursor=connection.cursor()
        cursor.execute("""
            SELECT f.id,f.user_id,f.kind,f.title,f.category,f.body_html,f.direct_url,f.status,f.created_at,f.updated_at,
                   u.username,COALESCE(NULLIF(u.display_name,''),u.username) AS display_name
            FROM beta_user_feedback f JOIN app_users u ON u.id=f.user_id
            WHERE f.kind=? ORDER BY f.updated_at DESC,f.id DESC
        """,(kind,))
        return jsonify({"tickets":_serialise(cursor.fetchall())})
    finally:
        connection.close()


@beta_center_bp.get("/api/beta/admin/user-feedback/<int:ticket_id>")
@require_user
def admin_user_feedback_detail(ticket_id):
    if not _admin_required(): return jsonify({"message":"Pouze administrátor."}),403
    connection=get_connection()
    try:
        item=_feedback_detail(connection.cursor(),ticket_id)
        if not item: return jsonify({"message":"Podnět nebyl nalezen."}),404
        return jsonify({"ticket":item})
    finally:
        connection.close()


@beta_center_bp.patch("/api/beta/admin/user-feedback/<int:ticket_id>")
@require_user
def admin_user_feedback_update(ticket_id):
    if not _admin_required(): return jsonify({"message":"Pouze administrátor."}),403
    data=request.get_json(silent=True) or {}
    connection=get_connection()
    try:
        cursor=connection.cursor()
        cursor.execute("SELECT id,user_id,kind,title FROM beta_user_feedback WHERE id=?",(ticket_id,))
        ticket=cursor.fetchone()
        if not ticket: return jsonify({"message":"Podnět nebyl nalezen."}),404
        status=data.get("status", "new")
        if status not in USER_FEEDBACK_STATUSES[ticket["kind"]]:
            return jsonify({"message":"Neplatný stav podnětu."}),400
        title=str(data.get("title",ticket["title"]) or "").strip()
        body=str(data.get("body_html") or "")
        if not title or len(title)>180 or (body and len(body)>100000):
            return jsonify({"message":"Zkontroluj název a obsah podnětu."}),400
        cursor.execute("""
            UPDATE beta_user_feedback SET title=?,body_html=CASE WHEN ?='' THEN body_html ELSE ? END,
                status=?,updated_at=NOW() WHERE id=?
        """,(title,body,body,status,ticket_id))
        create_notification(cursor,ticket["user_id"],"user_feedback_status","Změna stavu tvého podnětu",
            f"{title} · {status}","/account?tab=support",{"feedback_id":ticket_id,"status":status})
        connection.commit()
        return jsonify({"message":"Podnět byl aktualizován."})
    finally:
        connection.close()


@beta_center_bp.post("/api/beta/admin/user-feedback/<int:ticket_id>/messages")
@require_user
def admin_user_feedback_message(ticket_id):
    if not _admin_required(): return jsonify({"message":"Pouze administrátor."}),403
    data=request.get_json(silent=True) or {}
    body=str(data.get("body_html") or "")
    if not body.strip() or len(body)>100000: return jsonify({"message":"Napiš zprávu."}),400
    connection=get_connection()
    try:
        cursor=connection.cursor()
        cursor.execute("SELECT id,user_id,title FROM beta_user_feedback WHERE id=?",(ticket_id,))
        ticket=cursor.fetchone()
        if not ticket: return jsonify({"message":"Podnět nebyl nalezen."}),404
        cursor.execute("INSERT INTO beta_user_feedback_messages(feedback_id,author_id,body_html) VALUES(?,?,?)",(ticket_id,request.user_id,body))
        cursor.execute("UPDATE beta_user_feedback SET updated_at=NOW() WHERE id=?",(ticket_id,))
        create_notification(cursor,ticket["user_id"],"user_feedback_reply","Administrace odpověděla na tvůj podnět",
            ticket["title"],"/account?tab=support",{"feedback_id":ticket_id})
        connection.commit()
        return jsonify({"message":"Odpověď byla odeslána."}),201
    finally:
        connection.close()


@beta_center_bp.delete("/api/beta/admin/user-feedback/<int:ticket_id>")
@require_user
def admin_user_feedback_delete(ticket_id):
    if not _admin_required(): return jsonify({"message":"Pouze administrátor."}),403
    connection=get_connection()
    try:
        cursor=connection.cursor()
        cursor.execute("DELETE FROM beta_user_feedback WHERE id=? RETURNING user_id,title",(ticket_id,))
        ticket=cursor.fetchone()
        if not ticket: return jsonify({"message":"Podnět nebyl nalezen."}),404
        create_notification(cursor,ticket["user_id"],"user_feedback_deleted","Tvůj podnět byl odstraněn",
            ticket["title"],"/account?tab=support")
        connection.commit()
        return jsonify({"message":"Podnět byl odstraněn."})
    finally:
        connection.close()
