import { useCallback, useEffect, useMemo, useState } from "react";
import DragonflyLoader from "../components/DragonflyLoader";
import RichTextEditor from "../components/RichTextEditor";
import "./BetaAdminPage.css";

const API_BASE = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1" ? "http://localhost:5000/api" : "https://ineveryunivers-books-api.onrender.com/api";
const CATEGORY = { books: "Knihy", music: "Hudba", videos: "Filmotéka", community: "Komunita", account: "Účet", mobile: "Mobilní zobrazení", other: "Ostatní" };
const ISSUE_STATUS = { new: "Nové", reviewing: "Prověřuje se", in_progress: "V řešení", fixed: "Opraveno", rejected: "Zamítnuto" };
const IDEA_STATUS = { new: "Nový", considering: "K posouzení", planned: "Plánuje se", implemented: "Realizováno", declined: "Zamítnuto" };
const SUB_STATUS = { submitted: "Čeká na kontrolu", needs_info: "Potřebuje doplnění", approved: "Schváleno" };
const QUESTION_TYPES = [["single", "Jedna možnost"], ["multiple", "Více možností"], ["short", "Krátký text"], ["long", "Dlouhý text"], ["rating", "Hvězdičkové hodnocení"], ["scale", "Číselná škála"], ["yesno", "Ano / Ne"], ["media_choice", "Výběr obrázku, videa nebo zvuku"]];
const CHOICE_TYPES = new Set(["single", "multiple", "media_choice"]);
const NAV = [["overview", "Přehled", "⌂"], ["tasks", "Úkoly a odevzdání", "☷"], ["issues", "Hlášení", "⚑"], ["ideas", "Nápady", "✧"], ["userIssues", "Uživatelské problémy", "⚑"], ["userIdeas", "Uživatelské nápady", "✧"], ["news", "Oznámení", "◉"]];
const USER_FEEDBACK_STATUS = {new:"Nové",reviewing:"Prověřuje se",waiting_user:"Čeká na uživatele",in_progress:"V řešení",resolved:"Vyřešeno",rejected:"Zamítnuto",planned:"Plánuje se"};
const blankTask = () => ({ title: "", description: "", category: "other", priority: "normal", active_until: "", external_url: "", questions: [] });
const blankNews = { title: "", body: "" };

function cleanHtml(html = "") {
  const doc = new DOMParser().parseFromString(String(html), "text/html");
  doc.querySelectorAll("script,style,object,form,input,button").forEach((el) => el.remove());
  doc.querySelectorAll("*").forEach((el) => [...el.attributes].forEach((attr) => {
    if (/^on/i.test(attr.name) || ((attr.name === "src" || attr.name === "href") && /^\s*javascript:/i.test(attr.value))) el.removeAttribute(attr.name);
  }));
  return doc.body.innerHTML;
}
function RichContent({ html }) { return <div className="iu-beta-rich-content" dangerouslySetInnerHTML={{ __html: cleanHtml(html) }} />; }
function localDateTime(value) { if (!value) return ""; const d = new Date(value); const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return local.toISOString().slice(0, 16); }
function formatDate(value) { return value ? new Date(value).toLocaleString("cs-CZ") : "—"; }

export default function BetaAdminPage({ onOpenSurveys }) {
  const [section, setSection] = useState("overview");
  const [expandedTaskId, setExpandedTaskId] = useState(null); const [expandedSubmissionId, setExpandedSubmissionId] = useState(null); const [taskSort, setTaskSort] = useState("date"); const [showTaskForm, setShowTaskForm] = useState(false); const [expandedIssueId, setExpandedIssueId] = useState(null); const [expandedIdeaId, setExpandedIdeaId] = useState(null); const [expandedAnnouncementId, setExpandedAnnouncementId] = useState(null); const [issueSort, setIssueSort] = useState("date"); const [ideaSort, setIdeaSort] = useState("date"); const [newsSort, setNewsSort] = useState("date"); const [showNewsForm, setShowNewsForm] = useState(false); const [editingTaskId, setEditingTaskId] = useState(null); const [editingSubmissionId, setEditingSubmissionId] = useState(null); const [submissionEditDraft, setSubmissionEditDraft] = useState(null); const [editingAnnouncementId, setEditingAnnouncementId] = useState(null);
  const [overview, setOverview] = useState(null);
  const [issues, setIssues] = useState([]); const [ideas, setIdeas] = useState([]); const [submissions, setSubmissions] = useState([]);
  const [userFeedbackIssues,setUserFeedbackIssues]=useState([]); const [userFeedbackIdeas,setUserFeedbackIdeas]=useState([]); const [expandedUserFeedback,setExpandedUserFeedback]=useState(null); const [userFeedbackDetails,setUserFeedbackDetails]=useState({});
  const [taskForm, setTaskForm] = useState(blankTask); const [newsForm, setNewsForm] = useState(blankNews);
  const [questionDraft, setQuestionDraft] = useState({ title: "", description: "", question_type: "single", is_required: true, optionsText: "Možnost 1\nMožnost 2", min: 1, max: 10 });
  const [replyDrafts, setReplyDrafts] = useState({});
  const [busy, setBusy] = useState(false); const [loading, setLoading] = useState(true); const [error, setError] = useState(""); const [notice, setNotice] = useState("");

  const request = useCallback(async (path, options = {}) => {
    const response = await fetch(`${API_BASE}${path}`, { ...options, headers: { Authorization: `Bearer ${sessionStorage.getItem("userToken")}`, "Content-Type": "application/json", ...(options.headers || {}) } });
    const result = await response.json().catch(() => ({})); if (!response.ok) throw new Error(result.message || "Požadavek se nepodařilo dokončit."); return result;
  }, []);
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [summary, issueResult, ideaResult, submissionResult, userIssueResult, userIdeaResult] = await Promise.all([request("/beta/admin/overview"), request("/beta/admin/issues"), request("/beta/admin/ideas"), request("/beta/admin/submissions"), request("/beta/admin/user-feedback?kind=issue"), request("/beta/admin/user-feedback?kind=idea")]);
      setOverview(summary); setIssues(issueResult.issues || []); setIdeas(ideaResult.ideas || []); setSubmissions(submissionResult.submissions || []); setUserFeedbackIssues(userIssueResult.tickets||[]); setUserFeedbackIdeas(userIdeaResult.tickets||[]);
    } catch (err) { setError(err.message); } finally { setLoading(false); }
  }, [request]);
  useEffect(() => { load(); }, [load]);
  const stats = useMemo(() => ({
    activeTasks: (overview?.tasks || []).filter(t => !t.is_closed && t.is_active).length,
    newIssues: issues.filter(x => x.status === "new").length,
    openIdeas: ideas.filter(x => ["new", "considering"].includes(x.status)).length,
    pending: submissions.filter(x => ["submitted", "needs_info"].includes(x.status)).length,
    newUserIssues: userFeedbackIssues.filter(x => x.status === "new").length,
    newUserIdeas: userFeedbackIdeas.filter(x => x.status === "new").length,
  }), [overview, issues, ideas, submissions, userFeedbackIssues, userFeedbackIdeas]);

  async function runAction(action, message) { setBusy(true); setError(""); setNotice(""); try { await action(); setNotice(message); await load(); } catch (err) { setError(err.message); } finally { setBusy(false); } }
  async function createTask(e) {
    e.preventDefault();
    if (!taskForm.questions.length) { setError("Přidej alespoň jednu otázku do dotazníku k úkolu."); return; }
    const payload = { ...taskForm, active_until: taskForm.active_until ? new Date(taskForm.active_until).toISOString() : null };
    await runAction(async () => { await request(editingTaskId ? `/beta/admin/tasks/${editingTaskId}` : "/beta/admin/tasks", { method: editingTaskId ? "PATCH" : "POST", body: JSON.stringify(payload) }); setTaskForm(blankTask()); setEditingTaskId(null); setShowTaskForm(false); }, editingTaskId ? "Testovací úkol byl upraven." : "Testovací úkol byl vytvořen a odeslán testerům.");
  }
  async function createAnnouncement(e) { e.preventDefault(); await runAction(async () => { await request("/beta/admin/announcements", { method: "POST", body: JSON.stringify(newsForm) }); setNewsForm(blankNews); setShowNewsForm(false); }, "Oznámení bylo zveřejněno."); }
  function addQuestion(e) {
    e.preventDefault(); const title = questionDraft.title.trim(); if (!title) return;
    const options = CHOICE_TYPES.has(questionDraft.question_type) ? questionDraft.optionsText.split("\n").map(x => x.trim()).filter(Boolean).map(line => { if (questionDraft.question_type !== "media_choice") return line; const [label, url = ""] = line.split("|").map(x => x.trim()); const ext = url.toLowerCase(); return { label, media_url: url, media_type: /\.(mp4|webm|mov)(\?|$)/.test(ext) || /youtu\.be|youtube\.com/.test(ext) ? "video" : /\.(mp3|wav|ogg|m4a)(\?|$)/.test(ext) ? "audio" : "image" }; }) : [];
    if (CHOICE_TYPES.has(questionDraft.question_type) && options.length < 2) { setError("Výběrová otázka potřebuje alespoň dvě možnosti."); return; }
    setTaskForm(current => ({ ...current, questions: [...current.questions, { id: `q${Date.now()}`, title, description: questionDraft.description, question_type: questionDraft.question_type, is_required: questionDraft.is_required, options, settings: { min: Number(questionDraft.min), max: Number(questionDraft.max) } }] }));
    setQuestionDraft({ title: "", description: "", question_type: "single", is_required: true, optionsText: "Možnost 1\nMožnost 2", min: 1, max: 10 }); setError("");
  }
  async function sendAdminMessage(submission, status) {
    const body = (replyDrafts[submission.id] || "").trim(); if (!body) { setError("Napiš zprávu testerovi."); return; }
    await runAction(async () => { await request(`/beta/admin/submissions/${submission.id}/messages`, { method: "POST", body: JSON.stringify({ body, status }) }); setReplyDrafts(current => ({ ...current, [submission.id]: "" })); }, "Zpráva byla odeslána testerovi.");
  }
  async function extendTask(task) {
    const value = window.prompt("Nový termín testování ve formátu RRRR-MM-DDTHH:mm (např. 2026-12-30T18:00):", localDateTime(task.active_until));
    if (value === null) return;
    if (!value.trim() || Number.isNaN(new Date(value).getTime())) { setError("Zadej platné datum a čas."); return; }
    await runAction(() => request(`/beta/admin/tasks/${task.id}`, { method: "PATCH", body: JSON.stringify({ active_until: new Date(value).toISOString(), is_active: true }) }), "Termín testování byl prodloužen.");
  }
  function editTask(task) { setShowTaskForm(true); setEditingTaskId(task.id); setTaskForm({ title: task.title || "", description: task.description || "", category: task.category || "other", priority: task.priority || "normal", active_until: localDateTime(task.active_until), external_url: task.external_url || "", questions: task.questions || [] }); setSection("tasks"); window.scrollTo({ top: 0, behavior: "smooth" }); }
  function editQuestion(question) { const opts=(question.options||[]).map(o=>typeof o==="string"?o:`${o.label} | ${o.media_url||""}`).join("\n"); setQuestionDraft({title:question.title||"",description:question.description||"",question_type:question.question_type||"single",is_required:Boolean(question.is_required),optionsText:opts||"Možnost 1\nMožnost 2",min:question.settings?.min??1,max:question.settings?.max??10}); setTaskForm(current=>({...current,questions:current.questions.filter(q=>q.id!==question.id)})); }
  async function deleteTask(task) { if (!window.confirm(`Opravdu smazat úkol „${task.title}“ včetně všech odevzdání?`)) return; await runAction(() => request(`/beta/admin/tasks/${task.id}`, { method: "DELETE" }), "Úkol byl smazán."); }
  async function deleteSubmission(submission) { if (!window.confirm("Opravdu smazat toto odevzdání?")) return; await runAction(() => request(`/beta/admin/submissions/${submission.id}`, { method: "DELETE" }), "Odevzdání bylo smazáno."); setExpandedSubmissionId(null); }
  function beginEditSubmission(sub) { setEditingSubmissionId(sub.id); setSubmissionEditDraft({ answers: sub.answers || {}, note: sub.note || "", external_url: sub.external_url || "" }); }
  async function saveSubmissionEdit(sub) { await runAction(() => request(`/beta/admin/submissions/${sub.id}`, { method: "PATCH", body: JSON.stringify(submissionEditDraft) }), "Odpovědi testera byly upraveny."); setEditingSubmissionId(null); setSubmissionEditDraft(null); }
  async function deleteIssue(issue) { if (!window.confirm(`Smazat hlášení „${issue.title}“?`)) return; await runAction(() => request(`/beta/admin/issues/${issue.id}`, {method:"DELETE"}), "Hlášení bylo smazáno."); }
  async function deleteIdea(idea) { if (!window.confirm(`Smazat nápad „${idea.title}“?`)) return; await runAction(() => request(`/beta/admin/ideas/${idea.id}`, {method:"DELETE"}), "Nápad byl smazán."); }
  async function deleteAnnouncement(item) { if (!window.confirm(`Smazat oznámení „${item.title}“?`)) return; await runAction(() => request(`/beta/admin/announcements/${item.id}`, {method:"DELETE"}), "Oznámení bylo smazáno."); }
  async function saveIssue(issue) { await runAction(() => request(`/beta/admin/issues/${issue.id}`, { method: "PATCH", body: JSON.stringify({ status: issue.status, admin_reply: issue.admin_reply || "" }) }), "Hlášení bylo uloženo."); }
  async function saveIdea(idea) { await runAction(() => request(`/beta/admin/ideas/${idea.id}`, { method: "PATCH", body: JSON.stringify({ status: idea.status }) }), "Stav nápadu byl uložen."); }


  async function toggleUserFeedback(ticket) {
    if(expandedUserFeedback===ticket.id){setExpandedUserFeedback(null);return;}
    setExpandedUserFeedback(ticket.id);
    try { const d=await request(`/beta/admin/user-feedback/${ticket.id}`); setUserFeedbackDetails(cur=>({...cur,[ticket.id]:d.ticket})); }
    catch(err){setError(err.message);}
  }
  async function saveUserFeedback(ticket) {
    const detail=userFeedbackDetails[ticket.id]||ticket;
    await runAction(async()=>{
      await request(`/beta/admin/user-feedback/${ticket.id}`,{method:"PATCH",body:JSON.stringify({status:detail.status,title:detail.title,body_html:detail.body_html})});
    },"Uživatelský podnět byl uložen.");
  }
  async function replyUserFeedback(ticket) {
    const key=`uf-${ticket.id}`; const body=(replyDrafts[key]||"").trim();
    if(!body){setError("Napiš odpověď uživateli.");return;}
    await runAction(async()=>{
      await request(`/beta/admin/user-feedback/${ticket.id}/messages`,{method:"POST",body:JSON.stringify({body_html:body})});
      setReplyDrafts(cur=>({...cur,[key]:""}));
      const d=await request(`/beta/admin/user-feedback/${ticket.id}`);setUserFeedbackDetails(cur=>({...cur,[ticket.id]:d.ticket}));
    },"Odpověď byla odeslána uživateli.");
  }
  async function deleteUserFeedback(ticket) {
    if(!window.confirm(`Opravdu smazat podnět „${ticket.title}“?`))return;
    await runAction(()=>request(`/beta/admin/user-feedback/${ticket.id}`,{method:"DELETE"}),"Uživatelský podnět byl smazán.");
    setExpandedUserFeedback(null);
  }

  if (loading) return <div className="iu-beta-admin-loading"><DragonflyLoader size={52} /></div>;
  return <div className="iu-beta-admin">
    <div className="iu-beta-admin-heading"><div><span className="iu-beta-admin-kicker">IN EVERY UNIVERSE · INTERNÍ SPRÁVA</span><h2>Beta administrace</h2><p>Řízení testování, zadávání úkolů a zpětná vazba od testerů.</p></div><button className="iu-beta-admin-refresh" type="button" onClick={load}>↻ Obnovit data</button></div>
    {error && <div className="iu-beta-admin-alert is-error">{error}</div>}{notice && <div className="iu-beta-admin-alert is-success">{notice}</div>}
    <div className="iu-beta-admin-stats"><article><strong>{stats.activeTasks}</strong><span>Aktivní úkoly</span></article><article><strong>{stats.pending}</strong><span>Čekající odevzdání</span></article><article><strong>{stats.newIssues}</strong><span>Nová hlášení</span></article><article><strong>{stats.openIdeas}</strong><span>Nápady k posouzení</span></article></div>
    <nav className="iu-beta-admin-nav">{NAV.map(([id, label, icon]) => {
      const freshCount = id === "userIssues" ? stats.newUserIssues : id === "userIdeas" ? stats.newUserIdeas : id === "issues" ? stats.newIssues : id === "ideas" ? stats.openIdeas : id === "tasks" ? stats.pending : 0;
      return <button key={id} type="button" className={`${section === id ? "is-active" : ""} ${freshCount > 0 && (id === "userIssues" || id === "userIdeas") ? "has-new-items" : ""}`} onClick={() => setSection(id)}>{icon} {label}{freshCount > 0 && <b aria-label={`${freshCount} nových položek`}>{freshCount}</b>}</button>;
    })}</nav>

    {section === "overview" && <div className="iu-beta-admin-grid"><section className="iu-beta-admin-panel"><h3>Rychlé akce</h3><button onClick={() => setSection("tasks")}>＋ Zadat nový testovací úkol</button><button onClick={() => setSection("submissions")}>Zkontrolovat odevzdané úkoly</button><button onClick={() => setSection("issues")}>Otevřít hlášení</button><button onClick={() => setSection("ideas")}>Prohlédnout nápady</button><button onClick={() => setSection("userIssues")}>Uživatelské problémy</button><button onClick={() => setSection("userIdeas")}>Uživatelské nápady</button><button onClick={onOpenSurveys}>Otevřít správu dotazníků ↗</button></section><section className="iu-beta-admin-panel"><h3>Poslední odevzdání</h3>{submissions.slice(0, 6).map(s => <div className="iu-beta-admin-inbox-row" key={s.id}><span><strong>{s.task_title}</strong><small>{s.display_name || s.username} · {formatDate(s.submitted_at)}</small></span><em>{SUB_STATUS[s.status]}</em></div>)}{!submissions.length && <p className="iu-beta-admin-empty">Zatím žádná odevzdání.</p>}</section></div>}

    {section === "tasks" && <>
      <section className="iu-beta-admin-panel iu-beta-collapsible-create">
        <button type="button" className={`iu-beta-section-toggle ${showTaskForm ? "is-open" : ""}`} onClick={() => setShowTaskForm(v => !v)}>
          <span><strong>{editingTaskId ? "Upravit testovací úkol" : "Nový testovací úkol"}</strong><small>{editingTaskId ? "Uprav zadání a dotazník existujícího úkolu." : "Kliknutím rozbalíš formulář pro zadání nového úkolu a jeho dotazníku."}</small></span><b>{showTaskForm ? "−" : "+"}</b>
        </button>
        {showTaskForm && <div className="iu-beta-collapsible-content">
      <form className="iu-beta-admin-form" onSubmit={createTask}><h3>{editingTaskId ? "Upravit testovací úkol" : "Nový testovací úkol"}</h3>
        <label>Název úkolu<input required maxLength={180} value={taskForm.title} onChange={e => setTaskForm({ ...taskForm, title: e.target.value })}/></label>
        <label>Instrukce pro testery</label><RichTextEditor value={taskForm.description} onChange={v => setTaskForm(x => ({ ...x, description: v }))} minHeight={220} placeholder="Popiš, co mají testeři vyzkoušet…" />
        <label>Přímý odkaz (nepovinné)<input type="url" placeholder="https://…" value={taskForm.external_url} onChange={e => setTaskForm({ ...taskForm, external_url: e.target.value })}/></label>
        <div className="iu-beta-admin-fields"><label>Oblast<select value={taskForm.category} onChange={e => setTaskForm({ ...taskForm, category: e.target.value })}>{Object.entries(CATEGORY).map(([v,l]) => <option key={v} value={v}>{l}</option>)}</select></label><label>Priorita<select value={taskForm.priority} onChange={e => setTaskForm({ ...taskForm, priority: e.target.value })}><option value="low">Nízká</option><option value="normal">Běžná</option><option value="high">Vysoká</option></select></label></div>
        <label>Aktivní do – datum a čas<input required type="datetime-local" value={taskForm.active_until} onChange={e => setTaskForm({ ...taskForm, active_until: e.target.value })}/><small>Po tomto okamžiku backend automaticky uzavře odevzdávání.</small></label>
        <div className="iu-beta-question-builder"><h4>Otázky k odevzdání</h4><p>Po splnění tester vyplní tyto otázky. Poznámka a případný odkaz se přidají automaticky.</p>
          {taskForm.questions.map((q, i) => <div className="iu-beta-question-chip" key={q.id}><span>{i + 1}. <b>{q.title}</b><small>{QUESTION_TYPES.find(x => x[0] === q.question_type)?.[1]} · {q.is_required ? "Povinná" : "Nepovinná"}</small></span><div className="iu-beta-question-chip-actions"><button type="button" onClick={() => editQuestion(q)}>Upravit</button><button type="button" onClick={() => setTaskForm(x => ({ ...x, questions: x.questions.filter(y => y.id !== q.id) }))}>Odebrat</button></div></div>)}
          <div className="iu-beta-question-form"><label>Znění otázky<input value={questionDraft.title} onChange={e => setQuestionDraft({ ...questionDraft, title: e.target.value })} placeholder="Na co se chceš zeptat?"/></label><label>Popis otázky (nepovinný)</label><RichTextEditor value={questionDraft.description} onChange={v => setQuestionDraft(x => ({ ...x, description: v }))} minHeight={120} placeholder="Doplňující vysvětlení, obrázek, odkaz, video nebo zvuk…"/><label>Typ<select value={questionDraft.question_type} onChange={e => setQuestionDraft({ ...questionDraft, question_type: e.target.value })}>{QUESTION_TYPES.map(([v,l]) => <option key={v} value={v}>{l}</option>)}</select></label>{CHOICE_TYPES.has(questionDraft.question_type) && <label>Možnosti odpovědí<textarea rows={3} value={questionDraft.optionsText} onChange={e => setQuestionDraft({ ...questionDraft, optionsText: e.target.value })}/><small>Každou možnost napiš na samostatný řádek. U typu výběr média použij formát Popisek | HTTPS adresa média.</small></label>}{questionDraft.question_type === "scale" && <div className="iu-beta-admin-fields"><label>Minimum<input type="number" value={questionDraft.min} onChange={e => setQuestionDraft({ ...questionDraft, min: e.target.value })}/></label><label>Maximum<input type="number" value={questionDraft.max} onChange={e => setQuestionDraft({ ...questionDraft, max: e.target.value })}/></label></div>}<label className="iu-beta-check"><input type="checkbox" checked={questionDraft.is_required} onChange={e => setQuestionDraft({ ...questionDraft, is_required: e.target.checked })}/> Povinná otázka</label><button type="button" onClick={addQuestion}>＋ Přidat otázku</button></div>
        </div><div className="iu-beta-admin-form-actions"><button className="iu-beta-admin-primary" disabled={busy}>{editingTaskId ? "Uložit změny úkolu" : "Zadat úkol testerům"}</button>{editingTaskId && <button type="button" className="iu-beta-admin-cancel" onClick={() => { setEditingTaskId(null); setTaskForm(blankTask()); }}>Zrušit úpravy</button>}</div>
      </form>
        </div>}
      </section>
    </>}

    {section === "tasks" && <section className="iu-beta-admin-panel iu-beta-task-browser"><div className="iu-beta-task-browser-heading"><div><h3>Testovací úkoly a jejich odevzdání</h3><p>Rozklikni úkol, zobraz testery a potom konkrétní odpovědi.</p></div><label>Řadit podle<select value={taskSort} onChange={e => setTaskSort(e.target.value)}><option value="date">Data zadání</option><option value="alphabet">Abecedy</option><option value="topic">Tématu</option></select></label></div>{[...(overview?.tasks || [])].sort((a,b) => taskSort === "alphabet" ? a.title.localeCompare(b.title,"cs") : taskSort === "topic" ? (CATEGORY[a.category] || a.category).localeCompare(CATEGORY[b.category] || b.category,"cs") : new Date(b.created_at || 0)-new Date(a.created_at || 0)).map(task => { const taskSubs = submissions.filter(x => Number(x.task_id) === Number(task.id)); const isExpanded = expandedTaskId === task.id; return <article className={`iu-beta-task-group ${isExpanded ? "is-expanded" : ""}`} key={`browser-${task.id}`}><div className="iu-beta-task-group-heading"><button type="button" className="iu-beta-task-group-toggle" onClick={() => { setExpandedTaskId(isExpanded ? null : task.id); setExpandedSubmissionId(null); }}><span><strong>{task.title}</strong><small>{CATEGORY[task.category] || task.category} · {formatDate(task.created_at)} · {taskSubs.length} odevzdání</small></span><b>{isExpanded ? "−" : "+"}</b></button><div className="iu-beta-task-inline-actions"><button type="button" onClick={() => editTask(task)}>Upravit</button><button type="button" className="iu-beta-danger-button" onClick={() => deleteTask(task)}>Smazat</button></div></div>{isExpanded && <div className="iu-beta-task-group-body">{taskSubs.length ? taskSubs.map(sub => <div className="iu-beta-submission-row" key={sub.id}><button type="button" className={expandedSubmissionId === sub.id ? "is-selected" : ""} onClick={() => setExpandedSubmissionId(expandedSubmissionId === sub.id ? null : sub.id)}><span><strong>{sub.display_name || sub.username}</strong><small>{formatDate(sub.submitted_at)} · {SUB_STATUS[sub.status]}</small></span><b>{expandedSubmissionId === sub.id ? "Skrýt odpovědi" : "Zobrazit odpovědi"}</b></button>{expandedSubmissionId === sub.id && <div className="iu-beta-submission-detail"><div className="iu-beta-submission-detail-head"><strong>Odevzdání testera</strong><button type="button" className="iu-beta-danger-button" onClick={() => deleteSubmission(sub)}>Smazat odevzdání</button></div><p><b>Tester:</b> {sub.display_name || sub.username}</p><p><b>Datum splnění:</b> {formatDate(sub.submitted_at)}</p>{editingSubmissionId === sub.id && submissionEditDraft ? <div className="iu-beta-submission-edit"><h4>Upravit odpovědi</h4>{(sub.questions || []).map((q,i) => <label key={q.id}>{i+1}. {q.title}{renderAdminAnswerEditor(q,submissionEditDraft.answers?.[String(q.id)] || {}, next => setSubmissionEditDraft(d => ({...d,answers:{...d.answers,[String(q.id)]:next}})))}</label>)}<label>Poznámka<RichTextEditor value={submissionEditDraft.note} onChange={v=>setSubmissionEditDraft(d=>({...d,note:v}))} minHeight={140}/></label><label>Přímý odkaz<input type="url" value={submissionEditDraft.external_url} onChange={e=>setSubmissionEditDraft(d=>({...d,external_url:e.target.value}))}/></label><button type="button" disabled={busy} onClick={()=>saveSubmissionEdit(sub)}>Uložit opravené odpovědi</button><button type="button" className="iu-beta-admin-cancel" onClick={()=>{setEditingSubmissionId(null);setSubmissionEditDraft(null);}}>Zrušit</button></div> : <><div className="iu-beta-answer"><b>Poznámka</b><RichContent html={sub.note || "<p>Bez poznámky.</p>"}/></div>{sub.external_url && <p><a href={sub.external_url} target="_blank" rel="noreferrer">Odkaz testera ↗</a></p>}{(sub.questions || []).map((q,i) => <div className="iu-beta-answer" key={q.id}><b>{i+1}. {q.title}</b><small>{QUESTION_TYPES.find(x => x[0] === q.question_type)?.[1]}</small><p>{formatAnswer(q,sub.answers?.[String(q.id)])}</p></div>)}<button type="button" onClick={()=>beginEditSubmission(sub)}>Upravit odpovědi testera</button></>}{sub.messages?.length > 0 && <div className="iu-beta-thread"><b>Komunikace</b>{sub.messages.map(m => <div className={`iu-beta-message ${m.sender_role}`} key={m.id}><small>{m.sender_role === "admin" ? "Administrátor" : "Tester"} · {formatDate(m.created_at)}</small><RichContent html={m.body}/></div>)}</div>}<label>Odpověď / žádost o doplnění</label><RichTextEditor value={replyDrafts[sub.id] || ""} onChange={v => setReplyDrafts(x => ({ ...x, [sub.id]: v }))} minHeight={120}/><div className="iu-beta-admin-record-actions"><button type="button" disabled={busy} onClick={() => sendAdminMessage(sub,"needs_info")}>Odeslat a požádat o doplnění</button><button type="button" disabled={busy} onClick={() => sendAdminMessage(sub,"approved")}>Odeslat a schválit</button></div></div>}</div>) : <p className="iu-beta-admin-empty">Tento úkol zatím nikdo neodevzdal.</p>}</div>}</article>})}</section>}

    {section === "submissions" && <section className="iu-beta-admin-panel"><h3>Odevzdané testovací úkoly ({submissions.length})</h3>{submissions.map(s => <article className="iu-beta-admin-record iu-beta-submission" key={s.id}><div className="iu-beta-admin-record-head"><div><h4>{s.task_title}</h4><small>{s.display_name || s.username} · Odevzdáno: {formatDate(s.submitted_at)}</small></div><span>{SUB_STATUS[s.status]}</span></div><div className="iu-beta-answer"><b>Poznámka testera</b><RichContent html={s.note || "<p>Tester poznámku nepřidal.</p>"}/></div>{s.external_url && <p><a href={s.external_url} target="_blank" rel="noreferrer">Odkaz přiložený testerem ↗</a></p>}{(s.questions || []).map((q, i) => <div className="iu-beta-answer" key={q.id}><b>{i + 1}. {q.title}</b><small>{QUESTION_TYPES.find(x => x[0] === q.question_type)?.[1]}</small><p>{formatAnswer(q, s.answers?.[String(q.id)])}</p></div>)}{s.messages?.length > 0 && <div className="iu-beta-thread"><b>Komunikace</b>{s.messages.map(m => <div className={`iu-beta-message ${m.sender_role}`} key={m.id}><small>{m.sender_role === "admin" ? "Administrátor" : "Tester"} · {formatDate(m.created_at)}</small><RichContent html={m.body}/></div>)}</div>}<label>Odpověď / žádost o doplnění</label><RichTextEditor value={replyDrafts[s.id] || ""} onChange={v => setReplyDrafts(x => ({ ...x, [s.id]: v }))} minHeight={130} placeholder="Napiš testerovi, co potřebuješ doplnit…"/><div className="iu-beta-admin-record-actions"><button type="button" disabled={busy} onClick={() => sendAdminMessage(s, "needs_info")}>Odeslat a požádat o doplnění</button><button type="button" disabled={busy} onClick={() => sendAdminMessage(s, "approved")}>Odeslat a schválit</button></div></article>)}{!submissions.length && <p className="iu-beta-admin-empty">Zatím nikdo neodevzdal žádný úkol.</p>}</section>}

    {section === "issues" && <section className="iu-beta-admin-panel iu-beta-record-browser">
      <div className="iu-beta-task-browser-heading"><div><h3>Doručená hlášení ({issues.length})</h3><p>Rozklikni hlášení pro zobrazení popisu, odpovědi a změnu stavu.</p></div><label>Řadit podle<select value={issueSort} onChange={e => setIssueSort(e.target.value)}><option value="date">Data přijetí</option><option value="alphabet">Abecedy</option><option value="topic">Tématu</option></select></label></div>
      {[...issues].sort((a,b) => issueSort === "alphabet" ? a.title.localeCompare(b.title,"cs") : issueSort === "topic" ? (CATEGORY[a.category] || a.category || "").localeCompare(CATEGORY[b.category] || b.category || "","cs") : new Date(b.created_at || 0)-new Date(a.created_at || 0)).map(issue => { const open = expandedIssueId === issue.id; return <article className={`iu-beta-task-group ${open ? "is-expanded" : ""}`} key={issue.id}>
        <button type="button" className="iu-beta-task-group-toggle" onClick={() => setExpandedIssueId(open ? null : issue.id)}><span><strong>{issue.title}</strong><small>{issue.display_name || issue.username} · {CATEGORY[issue.category] || issue.category} · {formatDate(issue.created_at)}</small></span><em className={`iu-beta-status-pill status-${issue.status}`}>{ISSUE_STATUS[issue.status]}</em><b>{open ? "−" : "+"}</b></button>
        {open && <div className="iu-beta-task-group-body"><RichContent html={issue.description}/><label>Odpověď testerovi</label><RichTextEditor value={issue.admin_reply || ""} onChange={v => setIssues(cur => cur.map(x => x.id === issue.id ? { ...x, admin_reply: v } : x))} minHeight={130}/><div className="iu-beta-admin-record-actions"><select value={issue.status} onChange={e => setIssues(cur => cur.map(x => x.id === issue.id ? { ...x, status: e.target.value } : x))}>{Object.entries(ISSUE_STATUS).map(([v,l]) => <option key={v} value={v}>{l}</option>)}</select><button disabled={busy} onClick={() => saveIssue(issue)}>Uložit odpověď a stav</button><button type="button" className="iu-beta-danger-button" disabled={busy} onClick={() => deleteIssue(issue)}>Smazat hlášení</button></div></div>}
      </article>; })}
      {!issues.length && <p className="iu-beta-admin-empty">Zatím žádná hlášení.</p>}
    </section>}
    {section === "ideas" && <section className="iu-beta-admin-panel iu-beta-record-browser">
      <div className="iu-beta-task-browser-heading"><div><h3>Nápady a návrhy ({ideas.length})</h3><p>Rozklikni návrh pro zobrazení obsahu a změnu jeho stavu.</p></div><label>Řadit podle<select value={ideaSort} onChange={e => setIdeaSort(e.target.value)}><option value="date">Data přijetí</option><option value="alphabet">Abecedy</option><option value="topic">Tématu / stavu</option></select></label></div>
      {[...ideas].sort((a,b) => ideaSort === "alphabet" ? a.title.localeCompare(b.title,"cs") : ideaSort === "topic" ? (IDEA_STATUS[a.status] || a.status || "").localeCompare(IDEA_STATUS[b.status] || b.status || "","cs") : new Date(b.created_at || 0)-new Date(a.created_at || 0)).map(idea => { const open = expandedIdeaId === idea.id; return <article className={`iu-beta-task-group ${open ? "is-expanded" : ""}`} key={idea.id}>
        <button type="button" className="iu-beta-task-group-toggle" onClick={() => setExpandedIdeaId(open ? null : idea.id)}><span><strong>{idea.title}</strong><small>{idea.display_name || idea.username} · {formatDate(idea.created_at)}</small></span><em className={`iu-beta-status-pill status-${idea.status}`}>{IDEA_STATUS[idea.status]}</em><b>{open ? "−" : "+"}</b></button>
        {open && <div className="iu-beta-task-group-body"><RichContent html={idea.description}/><div className="iu-beta-admin-record-actions"><select value={idea.status} onChange={e => setIdeas(cur => cur.map(x => x.id === idea.id ? { ...x, status: e.target.value } : x))}>{Object.entries(IDEA_STATUS).map(([v,l]) => <option key={v} value={v}>{l}</option>)}</select><button disabled={busy} onClick={() => saveIdea(idea)}>Uložit stav</button><button type="button" className="iu-beta-danger-button" disabled={busy} onClick={() => deleteIdea(idea)}>Smazat nápad</button></div></div>}
      </article>; })}
      {!ideas.length && <p className="iu-beta-admin-empty">Zatím žádné nápady.</p>}
    </section>}

    {(section === "userIssues" || section === "userIdeas") && (() => {
      const kind=section==="userIssues"?"issue":"idea";
      const records=kind==="issue"?userFeedbackIssues:userFeedbackIdeas;
      const title=kind==="issue"?"Uživatelské problémy":"Uživatelské nápady";
      const allowedStatuses=kind==="idea"?USER_FEEDBACK_STATUS:Object.fromEntries(Object.entries(USER_FEEDBACK_STATUS).filter(([k])=>k!=="planned"));
      return <section className="iu-beta-admin-panel iu-beta-record-browser">
        <div className="iu-beta-task-browser-heading"><div><h3>{title} ({records.length})</h3><p>Soukromá schránka podnětů od všech registrovaných uživatelů. Nejde o interní beta hlášení.</p></div></div>
        {records.map(ticket=>{
          const open=expandedUserFeedback===ticket.id; const detail=userFeedbackDetails[ticket.id]||ticket;
          return <article className={`iu-beta-task-group ${open?"is-expanded":""} ${ticket.status==="new"?"has-unread-feedback":""}`} key={ticket.id}>
            <button type="button" className="iu-beta-task-group-toggle" onClick={()=>toggleUserFeedback(ticket)}>
              <span><strong>{ticket.title}</strong><small>{ticket.display_name||ticket.username} · {formatDate(ticket.created_at)} · {CATEGORY[ticket.category]||ticket.category}</small></span>
              <em className={`iu-beta-status-pill status-${ticket.status}`}>{USER_FEEDBACK_STATUS[ticket.status]||ticket.status}</em><b>{open?"−":"+"}</b>
            </button>
            {open&&<div className="iu-beta-task-group-body">
              <label>Upravit název podnětu<input value={detail.title||""} onChange={e=>setUserFeedbackDetails(cur=>({...cur,[ticket.id]:{...detail,title:e.target.value}}))}/></label>
              <label>Upravit obsah podnětu</label><RichTextEditor value={detail.body_html||""} onChange={v=>setUserFeedbackDetails(cur=>({...cur,[ticket.id]:{...detail,body_html:v}}))} minHeight={170}/>
              {detail.direct_url&&<p><a href={detail.direct_url} target="_blank" rel="noreferrer">Otevřít přiložený odkaz ↗</a></p>}
              <div className="iu-user-feedback-admin-thread">{(detail.messages||[]).map(msg=><article key={msg.id}><small>{msg.author_name} · {formatDate(msg.created_at)} · {msg.author_role==="admin"?"Administrace":"Uživatel"}</small><RichContent html={msg.body_html}/></article>)}</div>
              <label>Odpověď uživateli</label><RichTextEditor value={replyDrafts[`uf-${ticket.id}`]||""} onChange={v=>setReplyDrafts(cur=>({...cur,[`uf-${ticket.id}`]:v}))} minHeight={130} placeholder="Soukromá odpověď…"/>
              <div className="iu-beta-admin-record-actions"><button disabled={busy} onClick={()=>replyUserFeedback(ticket)}>Odeslat odpověď</button>
                <select value={detail.status||"new"} onChange={e=>setUserFeedbackDetails(cur=>({...cur,[ticket.id]:{...detail,status:e.target.value}}))}>{Object.entries(allowedStatuses).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select>
                <button disabled={busy} onClick={()=>saveUserFeedback(ticket)}>Uložit stav</button><button type="button" className="iu-beta-danger-button" disabled={busy} onClick={()=>deleteUserFeedback(ticket)}>Smazat podnět</button>
              </div>
            </div>}
          </article>;
        })}
        {!records.length&&<p className="iu-beta-admin-empty">V této schránce zatím nic není.</p>}
      </section>;
    })()}

    {section === "news" && <>
      <section className="iu-beta-admin-panel iu-beta-collapsible-create">
        <button type="button" className={`iu-beta-section-toggle ${showNewsForm || editingAnnouncementId ? "is-open" : ""}`} onClick={() => setShowNewsForm(v => !v)}><span><strong>{editingAnnouncementId ? "Upravit oznámení" : "Nové oznámení"}</strong><small>{editingAnnouncementId ? "Uprav obsah oznámení pro beta testery." : "Kliknutím rozbalíš editor nového oznámení."}</small></span><b>{showNewsForm || editingAnnouncementId ? "−" : "+"}</b></button>
        {(showNewsForm || editingAnnouncementId) && <div className="iu-beta-collapsible-content"><form className="iu-beta-admin-form" onSubmit={async e=>{e.preventDefault(); if(editingAnnouncementId){await runAction(()=>request(`/beta/admin/announcements/${editingAnnouncementId}`,{method:"PATCH",body:JSON.stringify(newsForm)}),"Oznámení bylo upraveno.");setEditingAnnouncementId(null);setNewsForm(blankNews);setShowNewsForm(false);}else{await createAnnouncement(e);}}}><label>Nadpis<input required value={newsForm.title} onChange={e => setNewsForm({ ...newsForm, title: e.target.value })}/></label><label>Text oznámení</label><RichTextEditor value={newsForm.body} onChange={v => setNewsForm(x => ({ ...x, body: v }))} minHeight={200}/><div className="iu-beta-admin-form-actions"><button className="iu-beta-admin-primary" disabled={busy}>{editingAnnouncementId ? "Uložit změny" : "Zveřejnit oznámení"}</button>{(editingAnnouncementId || showNewsForm) && <button type="button" className="iu-beta-admin-cancel" onClick={()=>{setEditingAnnouncementId(null);setNewsForm(blankNews);setShowNewsForm(false);}}>Zavřít</button>}</div></form></div>}
      </section>
      <section className="iu-beta-admin-panel iu-beta-record-browser"><div className="iu-beta-task-browser-heading"><div><h3>Oznámení ({(overview?.announcements || []).length})</h3><p>Každé oznámení můžeš rozbalit, upravit nebo odstranit.</p></div><label>Řadit podle<select value={newsSort} onChange={e => setNewsSort(e.target.value)}><option value="date">Data zveřejnění</option><option value="alphabet">Abecedy</option></select></label></div>
        {[...(overview?.announcements || [])].sort((a,b) => newsSort === "alphabet" ? a.title.localeCompare(b.title,"cs") : new Date(b.created_at || 0)-new Date(a.created_at || 0)).map(item => { const open = expandedAnnouncementId === item.id; return <article className={`iu-beta-task-group ${open ? "is-expanded" : ""}`} key={item.id}><button type="button" className="iu-beta-task-group-toggle" onClick={() => setExpandedAnnouncementId(open ? null : item.id)}><span><strong>{item.title}</strong><small>{formatDate(item.created_at)}</small></span><b>{open ? "−" : "+"}</b></button>{open && <div className="iu-beta-task-group-body"><RichContent html={item.body}/><div className="iu-beta-task-card-actions"><button type="button" onClick={()=>{setEditingAnnouncementId(item.id);setNewsForm({title:item.title,body:item.body});setShowNewsForm(true);window.scrollTo({top:0,behavior:"smooth"});}}>Upravit</button><button type="button" className="iu-beta-danger-button" onClick={()=>deleteAnnouncement(item)}>Smazat</button></div></div>}</article>; })}
        {!(overview?.announcements || []).length && <p className="iu-beta-admin-empty">Zatím žádná oznámení.</p>}
      </section>
    </>}

  </div>;
}
function renderAdminAnswerEditor(question, answer, onChange) {
  const kind=question.question_type; const options=question.options||[];
  if(kind==="single" || kind==="media_choice") return <select value={answer.option||""} onChange={e=>onChange({option:e.target.value})}><option value="">— Bez odpovědi —</option>{options.map((o,i)=><option key={i} value={typeof o==="string"?o:o.label}>{typeof o==="string"?o:o.label}</option>)}</select>;
  if(kind==="multiple") return <div className="iu-beta-admin-multi-edit">{options.map((o,i)=><label key={i}><input type="checkbox" checked={(answer.options||[]).includes(o)} onChange={e=>onChange({options:e.target.checked?[...(answer.options||[]),o]:(answer.options||[]).filter(x=>x!==o)})}/>{o}</label>)}</div>;
  if(kind==="yesno") return <select value={answer.value===true?"true":answer.value===false?"false":""} onChange={e=>onChange({value:e.target.value==="true"})}><option value="">— Bez odpovědi —</option><option value="true">Ano</option><option value="false">Ne</option></select>;
  if(kind==="rating") return <div className="iu-beta-stars">{[1,2,3,4,5].map(n=><button type="button" key={n} className={Number(answer.value)>=n?"selected":""} onClick={()=>onChange({value:n})}>★</button>)}</div>;
  if(kind==="scale") return <input type="number" min={question.settings?.min??1} max={question.settings?.max??10} value={answer.value??""} onChange={e=>onChange({value:Number(e.target.value)})}/>;
  if(kind==="long") return <textarea rows={4} value={answer.value||""} onChange={e=>onChange({value:e.target.value})}/>;
  return <input value={answer.value||""} onChange={e=>onChange({value:e.target.value})}/>;
}
function formatAnswer(question, answer) {
  if (!answer) return "—";
  const kind = question.question_type;
  if (["single", "media_choice"].includes(kind)) return answer.option || "—";
  if (kind === "multiple") return (answer.options || []).join(", ") || "—";
  if (kind === "yesno") return answer.value ? "Ano" : "Ne";
  if (kind === "rating") return `${answer.value || "—"} / 5`;
  if (kind === "scale") return `${answer.value ?? "—"} / ${question.settings?.max ?? 10}`;
  return answer.value || "—";
}
