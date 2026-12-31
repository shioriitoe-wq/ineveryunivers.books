"""Composable automatic badge-award engine.

Legacy configuration remains supported:
    {"event": "private_message", "threshold": 10}

Version 2 configuration:
    {
      "version": 2,
      "logic": "all",  # all | any
      "conditions": [{
        "event": "soundtrack_play",
        "metric": "distinct_subjects",  # count | distinct_subjects | distinct_days
        "threshold": 3,
        "filters": {"book_id": {"op": "eq", "value": 4}},
        "time": {"last_days": 30}
      }]
    }

Nested groups are supported in the same shape using {"logic": "any", "conditions": [...]}.
The caller owns the transaction; this module never commits or closes the connection.
"""

import json
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

SUPPORTED_EVENTS = {
    "registration", "login", "private_message", "video_play", "soundtrack_play",
    "chapter_opened", "chapter_read", "comment_created", "post_created", "reaction_received",
    "section_visit", "page_visit", "secret_found", "site_visit", "lyrics_opened",
    "soundtrack_download", "playlist_created", "video_download", "character_view",
    "poll_vote", "character_defended", "questionnaire_completed",
    "special_event_joined", "creative_challenge_joined", "theory_created",
    "calendar_reminder_set", "profile_updated", "video_collection_created", "community_chat_message",
    "theory_confirmed", "gallery_image_click", "trailer_play", "behind_scenes_play",
}


def _config(value):
    if isinstance(value, dict):
        return value
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
            return parsed if isinstance(parsed, dict) else {}
        except (TypeError, ValueError):
            return {}
    return {}


def _event_payload(value):
    if isinstance(value, dict):
        return value
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
            return parsed if isinstance(parsed, dict) else {}
        except (TypeError, ValueError):
            return {}
    return {}


def _matches_filter(payload, key, spec):
    if not isinstance(spec, dict) or "op" not in spec:
        spec = {"op": "eq", "value": spec}
    actual = payload.get(key)
    expected = spec.get("value")
    op = spec.get("op", "eq")
    if op == "eq":
        return str(actual) == str(expected)
    if op == "neq":
        return str(actual) != str(expected)
    if op == "contains":
        return str(expected or "").casefold() in str(actual or "").casefold()
    if op == "word":
        import re
        return bool(re.search(rf"(?<!\w){re.escape(str(expected or ''))}(?!\w)", str(actual or ""), re.IGNORECASE))
    if op == "in":
        values = expected if isinstance(expected, list) else []
        return str(actual) in {str(item) for item in values}
    if op == "gte":
        try: return float(actual) >= float(expected)
        except (TypeError, ValueError): return False
    if op == "lte":
        try: return float(actual) <= float(expected)
        except (TypeError, ValueError): return False
    return False


def _event_time_matches(row, time_config):
    if not time_config:
        return True
    payload = row["event_data"]
    last_days = time_config.get("last_days")
    if last_days is not None:
        try:
            if row["created_at"] < datetime.now(row["created_at"].tzinfo) - timedelta(days=max(0, int(last_days))):
                return False
        except (TypeError, ValueError):
            return False
    start = time_config.get("time_from")
    end = time_config.get("time_to")
    if start or end:
        local_text = payload.get("local_time")
        if local_text:
            current_time = str(local_text)[:5]
        else:
            zone_name = time_config.get("timezone", "Europe/Prague")
            try:
                current_time = row["created_at"].astimezone(ZoneInfo(zone_name)).strftime("%H:%M")
            except (ZoneInfoNotFoundError, ValueError):
                current_time = row["created_at"].strftime("%H:%M")
        if start and current_time < str(start)[:5]:
            return False
        if end and current_time > str(end)[:5]:
            return False
    weekdays = time_config.get("weekdays")
    if weekdays:
        zone_name = time_config.get("timezone", "Europe/Prague")
        try:
            weekday = row["created_at"].astimezone(ZoneInfo(zone_name)).isoweekday()
        except (ZoneInfoNotFoundError, ValueError):
            weekday = row["created_at"].isoweekday()
        if weekday not in [int(day) for day in weekdays]:
            return False
    return True


def _condition_met(cursor, user_id, condition, evaluation_cache=None):
    event_type = condition.get("event")
    if event_type not in SUPPORTED_EVENTS:
        return False
    try:
        threshold = max(1, int(condition.get("threshold", 1)))
    except (TypeError, ValueError):
        return False

    cache = evaluation_cache if isinstance(evaluation_cache, dict) else None
    event_rows_cache = cache.setdefault("event_rows", {}) if cache is not None else None
    if event_rows_cache is not None and event_type in event_rows_cache:
        rows = event_rows_cache[event_type]
    else:
        cursor.execute(
            """SELECT subject_key,event_data,created_at
               FROM app_badge_events
               WHERE user_id=? AND event_type=?
               ORDER BY created_at ASC""",
            (user_id, event_type),
        )
        rows = cursor.fetchall()
        if event_rows_cache is not None:
            event_rows_cache[event_type] = rows
    filters = condition.get("filters") or {}
    matched = []
    after_timestamp = cache.get("after_timestamp") if cache is not None else None
    for row in rows:
        if after_timestamp is not None and row.get("created_at") <= after_timestamp:
            continue
        payload = _event_payload(row.get("event_data"))
        if condition.get("subject_key") is not None and str(row.get("subject_key")) != str(condition["subject_key"]):
            continue
        if any(not _matches_filter(payload, key, spec) for key, spec in filters.items()):
            continue
        if not _event_time_matches(row, condition.get("time") or {}):
            continue
        matched.append((row, payload))

    metric = condition.get("metric", "count")
    if metric == "distinct_subjects":
        field = condition.get("distinct_field")
        values = set()
        for row, payload in matched:
            value = payload.get(field) if field else row.get("subject_key")
            if value is not None:
                values.add(str(value))
        actual = len(values)
    elif metric == "max_distinct_subjects_per_day":
        zone_name = (condition.get("time") or {}).get("timezone", "Europe/Prague")
        try:
            zone = ZoneInfo(zone_name)
        except (ZoneInfoNotFoundError, ValueError):
            zone = None
        by_day = {}
        for row, payload in matched:
            created = row["created_at"]
            day = created.astimezone(zone).date().isoformat() if zone else created.date().isoformat()
            field = condition.get("distinct_field")
            value = payload.get(field) if field else row.get("subject_key")
            if value is not None:
                by_day.setdefault(day, set()).add(str(value))
        actual = max((len(values) for values in by_day.values()), default=0)
    elif metric == "distinct_days":
        zone_name = (condition.get("time") or {}).get("timezone", "Europe/Prague")
        try:
            zone = ZoneInfo(zone_name)
        except (ZoneInfoNotFoundError, ValueError):
            zone = None
        days = set()
        for row, _payload in matched:
            created = row["created_at"]
            days.add(created.astimezone(zone).date().isoformat() if zone else created.date().isoformat())
        actual = len(days)
    else:
        actual = len(matched)
    return actual >= threshold


def _group_met(cursor, user_id, group, evaluation_cache=None):
    if not isinstance(group, dict):
        return False
    conditions = group.get("conditions") or []
    if not conditions:
        return False
    logic = group.get("logic", "all")
    results = []
    for item in conditions:
        if isinstance(item, dict) and "conditions" in item:
            results.append(_group_met(cursor, user_id, item, evaluation_cache))
        elif isinstance(item, dict):
            results.append(_condition_met(cursor, user_id, item, evaluation_cache))
        else:
            results.append(False)
    return any(results) if logic == "any" else all(results)


def _legacy_met(cursor, user_id, config, evaluation_cache=None):
    event_type = config.get("event")
    if event_type not in SUPPORTED_EVENTS:
        return False
    try:
        threshold = max(1, int(config.get("threshold", config.get("count", 1))))
    except (TypeError, ValueError):
        return False
    distinct = bool(config.get("distinct"))
    cache = evaluation_cache if isinstance(evaluation_cache, dict) else None
    counts = cache.setdefault("legacy_counts", {}) if cache is not None else None
    after_timestamp = cache.get("after_timestamp") if cache is not None else None
    # The cutoff differs by badge creation date; include it in the cache key
    # to avoid reusing a count calculated for another badge's history window.
    cache_key = (event_type, distinct, after_timestamp)
    if counts is not None and cache_key in counts:
        actual = counts[cache_key]
    else:
        if distinct:
            cursor.execute(
                """SELECT COUNT(DISTINCT subject_key) AS event_count FROM app_badge_events
                   WHERE user_id=? AND event_type=? AND subject_key IS NOT NULL
                     AND (? IS NULL OR created_at > ?)""",
                (user_id, event_type, after_timestamp, after_timestamp),
            )
        else:
            cursor.execute(
                """SELECT COUNT(*) AS event_count FROM app_badge_events
                   WHERE user_id=? AND event_type=? AND (? IS NULL OR created_at > ?)""",
                (user_id, event_type, after_timestamp, after_timestamp),
            )
        row = cursor.fetchone()
        actual = int(row["event_count"] or 0)
        if counts is not None:
            counts[cache_key] = actual
    return actual >= threshold


def _rule_met(cursor, user_id, config, evaluation_cache=None):
    if config.get("version") != 2:
        return _legacy_met(cursor, user_id, config, evaluation_cache)
    return _group_met(cursor, user_id, config, evaluation_cache)


def record_badge_event(cursor, user_id, event_type, reference_key=None, subject_key=None, event_data=None):
    """Record one event and award all matching badges, idempotently when keyed."""
    if not user_id or event_type not in SUPPORTED_EVENTS:
        return []
    event_payload = event_data if isinstance(event_data, dict) else {}
    payload = json.dumps(event_payload, ensure_ascii=False)
    cursor.execute(
        """INSERT INTO app_badge_events(user_id,event_type,reference_key,subject_key,event_data)
           VALUES(?,?,?,?,?::jsonb)
           ON CONFLICT (user_id,event_type,reference_key) WHERE reference_key IS NOT NULL
           DO NOTHING RETURNING id""",
        (user_id, event_type, str(reference_key) if reference_key is not None else None,
         str(subject_key) if subject_key is not None else None, payload),
    )
    inserted = cursor.fetchone()
    if not inserted:
        return []

    cursor.execute(
        """SELECT id,badge_key,title,condition_config,max_awards,starts_at,ends_at,created_at,category_id,
                  (starts_at IS NULL OR starts_at <= NOW())
                  AND (ends_at IS NULL OR ends_at >= NOW()) AS in_window
           FROM app_badges WHERE is_active=TRUE"""
    )
    badges = cursor.fetchall()
    # Read global award caps once instead of issuing one COUNT query per badge.
    capped_badge_ids = [badge["id"] for badge in badges if badge.get("max_awards") is not None]
    award_counts = {}
    if capped_badge_ids:
        placeholders = ",".join("?" for _ in capped_badge_ids)
        cursor.execute(
            f"SELECT badge_id, COUNT(*) AS award_count FROM app_user_badges "
            f"WHERE badge_id IN ({placeholders}) GROUP BY badge_id",
            tuple(capped_badge_ids),
        )
        award_counts = {row["badge_id"]: int(row["award_count"] or 0) for row in cursor.fetchall()}

    awarded = []
    # Reuse the same event rows across all badge rules evaluated for this event.
    # Each badge still applies its own created_at cutoff in Python, so award
    # history and "activity after badge creation" semantics remain unchanged.
    shared_event_rows = {}
    shared_legacy_counts = {}
    for badge in badges:
        # A badge only counts activity recorded after the badge itself was created.
        # Existing badges retain their original creation timestamp and history.
        evaluation_cache = {
            "event_rows": shared_event_rows,
            "legacy_counts": shared_legacy_counts,
            "after_timestamp": badge.get("created_at"),
        }
        config = _config(badge.get("condition_config"))
        if not config and badge.get("badge_key") == "first_steps":
            config = {"event": "registration", "threshold": 1}
        direct_match = bool(event_payload.get("badge_key") and str(event_payload.get("badge_key")) == str(badge.get("badge_key")))
        if not direct_match and (not config or not _rule_met(cursor, user_id, config, evaluation_cache)):
            continue
        if not badge.get("in_window"):
            continue
        if badge.get("max_awards") is not None:
            if award_counts.get(badge["id"], 0) >= int(badge["max_awards"]):
                continue
        cursor.execute(
            """INSERT INTO app_user_badges(user_id,badge_id,awarded_by)
               VALUES(?,?,NULL) ON CONFLICT(user_id,badge_id) DO NOTHING RETURNING badge_id""",
            (user_id, badge["id"]),
        )
        if cursor.fetchone():
            cursor.execute("INSERT INTO app_badge_award_notifications(user_id,badge_id) VALUES(?,?)", (user_id, badge["id"]))
            award_counts[badge["id"]] = award_counts.get(badge["id"], 0) + 1
            awarded.append(badge["badge_key"])
            category_id = badge.get("category_id")
            if category_id:
                cursor.execute("SELECT is_completed,title FROM app_badge_categories WHERE id=?", (category_id,))
                category = cursor.fetchone()
                if category and category.get("is_completed"):
                    cursor.execute("SELECT id FROM app_badges WHERE category_id=? AND is_active=TRUE", (category_id,))
                    category_badge_ids = [row["id"] for row in cursor.fetchall()]
                    if category_badge_ids:
                        marks = ",".join("?" for _ in category_badge_ids)
                        cursor.execute(f"SELECT COUNT(DISTINCT badge_id) AS total FROM app_user_badges WHERE user_id=? AND badge_id IN ({marks})",
                                       (user_id, *category_badge_ids))
                        if int(cursor.fetchone()["total"] or 0) == len(category_badge_ids):
                            cursor.execute("""INSERT INTO app_badge_category_completions(user_id,category_id,category_title)
                                               VALUES(?,?,?) ON CONFLICT(user_id,category_id) DO NOTHING RETURNING id""",
                                           (user_id, category_id, category["title"]))
                            if cursor.fetchone():
                                cursor.execute("""INSERT INTO app_user_notifications(user_id,notification_type,title,body,target_path,metadata)
                                                  VALUES(?,?,?,?,?,?::jsonb)""",
                                               (user_id, "badge_category_completed", "🏆 Dokončil jsi celou sérii odznaků!"
                                                f"Dokončil jsi všechny achievementy úrovně {category['title']}!\n\nJsme tak hrdé! ❤️ Prošel jsi všemi výzvami a získal každý odznak této série.\n\nPatříš na nástěnku!",
                                                "/community/sin-slavy", json.dumps({"category_id": category_id, "category_title": category["title"]}, ensure_ascii=False)))
    return awarded
