"""Discovery and catalogue endpoints for automatic badge events."""
import re
import json
import time
from flask import Blueprint, jsonify, request
from database.database import get_connection
from routes.user_auth import require_user
from routes.authorization import require_permission
from services.badge_awards import record_badge_event

badge_discovery_bp = Blueprint("badge_discovery", __name__)

SECTIONS = [
    {"key":"books","label":"Knihy","path":"/books"},
    {"key":"videos","label":"Videa","path":"/videos"},
    {"key":"music","label":"Hudba","path":"/soundtracks"},
    {"key":"community","label":"Komunita","path":"/community"},
]
PAGES = [
    ("books","/books/aeil","AEIL"),("books","/books/vespera","Vespera"),
    ("books","/books/nezacalo","(Ne)začalo to létem"),("books","/books/nezacalo-series","Série (Ne)začalo to létem"),
    ("books","/books/aeil/characters","Postavy AEIL"),("books","/books/aeil/chapters","Kapitoly AEIL"),
    ("books","/books/aeil/map","Mapa AEIL"),("books","/books/aeil/races","Rasy AEIL"),
    ("books","/books/aeil/word","Slovník AEIL"),("books","/books/vespera/characters","Postavy Vespera"),
    ("books","/books/vespera/documents","Dokumenty Vespera"),("books","/books/vespera/map","Mapa Vespera"),
    ("books","/books/vespera/word","Slovník Vespera"),("books","/books/nezacalo/chapters","Kapitoly (Ne)začalo to létem"),
    ("videos","/videos","Filmotéka"),("music","/soundtracks","Soundtracky"),
    ("community","/community/newsletter","Novinky"),("community","/community/fans","Fanoušci"),
]

@badge_discovery_bp.route('/api/badge-events', methods=['POST'])
@require_user
def track_badge_event():
    request_started = time.perf_counter()
    data=request.get_json(silent=True) or {}
    event=data.get('event'); allowed={'section_visit','page_visit','secret_found','site_visit','video_play'}
    if event not in allowed: return jsonify({'message':'Neplatná událost.'}),400
    key=str(data.get('subject_key') or '').strip()[:180]
    ref=str(data.get('reference_key') or '').strip()[:220]
    if not key or not ref: return jsonify({'message':'Chybí klíč události.'}),400
    payload=data.get('event_data') if isinstance(data.get('event_data'),dict) else {}
    # The server validates section IDs; clients cannot inflate section counts with arbitrary values.
    if event=='section_visit' and key not in {x['key'] for x in SECTIONS}:
        return jsonify({'message':'Neznámá sekce.'}),400
    if event=='video_play':
        if not key.isdigit(): return jsonify({'message':'Neplatné video.'}),400
        check=get_connection()
        try:
            c=check.cursor(); c.execute("SELECT id FROM media_videos WHERE id=?",(int(key),))
            if not c.fetchone(): return jsonify({'message':'Video nebylo nalezeno.'}),404
        finally: check.close()
    if event=='page_visit':
        known={item[1] for item in PAGES}
        dynamic=(r'/books/(?:aeil|vespera|nezacalo)/chapters/[A-Za-z0-9_-]+',r'/books/vespera/characters/[A-Za-z0-9_-]+',r'/project/[0-9]+',r'/project/[0-9]+/characters/[0-9]+',r'/project/[0-9]+/volume/[0-9]+/characters',r'/project/[0-9]+/characters/[0-9]+/gallery',r'/soundtracks/track/[A-Za-z0-9_-]+',r'/community/newsletter/[A-Za-z0-9_-]+')
        app_routes={
            '/books/aeil/characters','/books/aeil/chapters','/books/aeil/map','/books/aeil/races','/books/aeil/word',
            '/books/vespera','/books/vespera/characters','/books/vespera/documents','/books/vespera/map','/books/vespera/word',
            '/books/nezacalo','/books/nezacalo/volume/2','/books/nezacalo/volume/3','/books/nezacalo/volume/4','/books/nezacalo/volume/5',
            '/books/nezacalo-series','/books/nezacalo/chapters','/community','/community/fans','/community/hvezdny-sum',
            '/community/newsletter','/community/surveys','/community/calendar','/videos','/soundtracks','/soundtracks/all',
            '/soundtracks/books','/soundtracks/surprise'
        }
        dynamic += (r'/books/vespera/characters/[A-Za-z0-9_-]+/gallery', r'/community/newsletter/[A-Za-z0-9_-]+', r'/soundtracks/[^/]+')
        if key not in known and key not in app_routes and not any(re.fullmatch(pattern,key) for pattern in dynamic):
            return jsonify({'message':'Tato stránka není v katalogu návštěv.'}),400
    if event=='secret_found':
        curconn=get_connection()
        try:
            cur=curconn.cursor(); cur.execute("SELECT egg_key,series_key,egg_type FROM app_easter_eggs WHERE egg_key=? AND is_active=TRUE",(key,)); egg=cur.fetchone()
            if not egg: return jsonify({'message':'Tento objev není aktivní.'}),404
            payload={**payload,'series_key':egg['series_key'],'egg_type':egg['egg_type']}
            cur.execute("SELECT badge_key,reward_message FROM app_easter_eggs WHERE egg_key=?",(key,)); egg_reward=cur.fetchone()
            if egg_reward and egg_reward.get('badge_key'): payload['badge_key']=egg_reward['badge_key']
            if egg_reward and egg_reward.get('reward_message'): payload['reward_message']=egg_reward['reward_message']
        finally: curconn.close()
    conn=get_connection()
    try:
        cur=conn.cursor(); awarded=record_badge_event(cur,request.user_id,event,reference_key=ref,subject_key=key,event_data=payload)
        conn.commit()
        elapsed_ms = (time.perf_counter() - request_started) * 1000
        print(
            f"[BADGE-PERF] event={event} total={elapsed_ms:.1f} ms",
            flush=True,
        )
        return jsonify({'ok':True,'awarded':awarded})
    except Exception:
        conn.rollback(); raise
    finally: conn.close()

@badge_discovery_bp.route('/api/admin/badge-catalog', methods=['GET'])
@require_permission('users.view')
def badge_catalog():
    conn=get_connection()
    try:
        cur=conn.cursor(); items=[]
        for s in SECTIONS: items.append({'type':'section','key':s['key'],'label':s['label'],'group':'Hlavní sekce'})
        for section,path,label in PAGES: items.append({'type':'page','key':path,'label':label,'group':next(x['label'] for x in SECTIONS if x['key']==section)})
        # Read real catalogue rows without assuming optional display columns.
        for table, kind, group, candidates in [
            ('music_tracks','soundtrack','Skladby',('id','title','name')),
            ('media_videos','video','Videa',('id','title','name')),
            ('chapters','chapter','Kapitoly',('id','title','name')),
            ('characters','character','Postavy',('id','name','title')),
        ]:
            cur.execute("SELECT column_name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name=?",(table,))
            cols={r['column_name'] for r in cur.fetchall()}
            idcol=next((x for x in ('id','track_id','video_id') if x in cols),None)
            titlecol=next((x for x in ('title','name','track_name') if x in cols),None)
            if idcol and titlecol:
                cur.execute(f'SELECT "{idcol}" AS item_id, "{titlecol}" AS item_title FROM "{table}" ORDER BY "{titlecol}" LIMIT 1000')
                for r in cur.fetchall(): items.append({'type':kind,'key':str(r['item_id']),'label':str(r['item_title'] or r['item_id']),'group':group})
        cur.execute("SELECT egg_key,title,series_key,egg_type,is_active FROM app_easter_eggs ORDER BY series_key,title")
        for r in cur.fetchall(): items.append({'type':'egg','key':r['egg_key'],'label':r['title'],'group':'Tajné objevy','series_key':r['series_key'],'active':bool(r['is_active'])})
        return jsonify({'items':items,'sections':SECTIONS,'pages':[{'key':p,'label':l,'section':s} for s,p,l in PAGES]})
    finally: conn.close()

@badge_discovery_bp.route('/api/easter-eggs/active', methods=['GET'])
@require_user
def active_easter_eggs():
    # Public placement metadata only; hidden elements are rendered for signed-in users.
    conn=get_connection()
    try:
        cur=conn.cursor()
        cur.execute("SELECT egg_key,title,description,series_key,egg_type,placement,placement_config,action_type,target_url,reward_message,badge_key FROM app_easter_eggs WHERE is_active=TRUE ORDER BY created_at")
        return jsonify({'eggs':[dict(r) for r in cur.fetchall()]})
    finally: conn.close()

@badge_discovery_bp.route('/api/admin/easter-eggs', methods=['GET','POST'])
@require_permission('users.manage')
def manage_easter_eggs():
    conn=get_connection()
    try:
        cur=conn.cursor()
        if request.method=='GET':
            cur.execute("SELECT egg_key,title,description,series_key,egg_type,placement,placement_config,action_type,target_url,reward_message,badge_key,is_active,created_at FROM app_easter_eggs ORDER BY series_key,title")
            return jsonify({'eggs':[dict(r) for r in cur.fetchall()]})
        d=request.get_json(silent=True) or {}; key=re.sub(r'[^a-z0-9_-]+','-',str(d.get('egg_key') or '').lower()).strip('-')
        title=str(d.get('title') or '').strip(); series=str(d.get('series_key') or 'obecne').strip()[:80]
        if not key or not title: return jsonify({'message':'Vyplň interní klíč a název.'}),400
        config=d.get('placement_config') if isinstance(d.get('placement_config'),dict) else {}
        action=str(d.get('action_type') or 'reward')
        if action not in {'reward','message','link'}: action='reward'
        badge_key=str(d.get('badge_key') or '').strip() or None
        if badge_key:
            cur.execute("SELECT badge_key FROM app_badges WHERE badge_key=? AND is_active=TRUE",(badge_key,))
            if not cur.fetchone(): return jsonify({'message':'Vybraný odznak neexistuje nebo není aktivní.'}),400
        cur.execute("INSERT INTO app_easter_eggs(egg_key,title,description,series_key,egg_type,placement,is_active,placement_config,action_type,target_url,reward_message,badge_key) VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(egg_key) DO UPDATE SET title=EXCLUDED.title,description=EXCLUDED.description,series_key=EXCLUDED.series_key,egg_type=EXCLUDED.egg_type,placement=EXCLUDED.placement,is_active=EXCLUDED.is_active,placement_config=EXCLUDED.placement_config,action_type=EXCLUDED.action_type,target_url=EXCLUDED.target_url,reward_message=EXCLUDED.reward_message,badge_key=EXCLUDED.badge_key,updated_at=NOW()",(key,title,str(d.get('description') or ''),series,str(d.get('egg_type') or 'secret')[:30],str(d.get('placement') or '')[:240],bool(d.get('is_active',True)),json.dumps(config,ensure_ascii=False),action,str(d.get('target_url') or '')[:1000],str(d.get('reward_message') or '')[:500],badge_key))
        conn.commit(); return jsonify({'message':'Tajný objev byl uložen.','egg_key':key}),201
    except Exception: conn.rollback(); raise
    finally: conn.close()

@badge_discovery_bp.route('/api/admin/easter-eggs/<egg_key>', methods=['DELETE'])
@require_permission('users.manage')
def delete_easter_egg(egg_key):
    conn=get_connection()
    try:
        cur=conn.cursor(); cur.execute("UPDATE app_easter_eggs SET is_active=FALSE,updated_at=NOW() WHERE egg_key=?",(egg_key,)); conn.commit()
        return jsonify({'message':'Tajný objev byl deaktivován.'})
    finally: conn.close()
