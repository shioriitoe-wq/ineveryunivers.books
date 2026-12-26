import { useEffect, useState } from "react";
import RichTextEditor from "../components/RichTextEditor";
import "./UserFeedbackPanel.css";

const STATUS = { new:"Nové", reviewing:"Prověřuje se", waiting_user:"Čeká na uživatele", in_progress:"V řešení", resolved:"Vyřešeno", rejected:"Zamítnuto", planned:"Plánuje se" };
const STATUS_CLASS = { new:"new", reviewing:"reviewing", waiting_user:"waiting", in_progress:"progress", resolved:"resolved", rejected:"rejected", planned:"planned" };
const cleanHtml = (html="") => {
  const doc = new DOMParser().parseFromString(String(html),"text/html");
  doc.querySelectorAll("script,style,object,form,input,button").forEach(el=>el.remove());
  doc.querySelectorAll("*").forEach(el=>[...el.attributes].forEach(a=>{if(/^on/i.test(a.name)||((a.name==="src"||a.name==="href")&&/^\s*javascript:/i.test(a.value)))el.removeAttribute(a.name);}));
  return doc.body.innerHTML;
};
function FeedbackBody({html}) { return <div className="iu-feedback-rich" dangerouslySetInnerHTML={{__html:cleanHtml(html)}}/>; }

export default function UserFeedbackPanel({request}) {
  const [tickets,setTickets]=useState([]),[kind,setKind]=useState("issue"),[title,setTitle]=useState(""),[category,setCategory]=useState("other"),[body,setBody]=useState(""),[url,setUrl]=useState("");
  const [active,setActive]=useState(null),[detail,setDetail]=useState(null),[reply,setReply]=useState(""),[editing,setEditing]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
  async function load(){try{const d=await request("/user-feedback");setTickets(d.tickets||[]);}catch(e){setError(e.message);}}
  useEffect(()=>{load();},[]);
  async function openTicket(id){setActive(id);setEditing(false);setError("");try{const d=await request(`/user-feedback/${id}`);setDetail(d.ticket);}catch(e){setError(e.message);}}
  function resetForm(){setTitle("");setBody("");setUrl("");setCategory("other");setKind("issue");setEditing(false);setActive(null);setDetail(null);}
  async function submit(e){e.preventDefault();setBusy(true);setError("");setNotice("");try{
    const payload={title,body_html:body,direct_url:url,category,kind};
    if(editing&&active) await request(`/user-feedback/${active}`,{method:"PATCH",body:JSON.stringify(payload)});
    else await request("/user-feedback",{method:"POST",body:JSON.stringify(payload)});
    setNotice(editing?"Podnět byl upraven.":"Děkujeme, podnět byl odeslán administraci.");resetForm();await load();
  }catch(e){setError(e.message);}finally{setBusy(false);}}
  async function sendReply(e){e.preventDefault();if(!reply.trim())return;setBusy(true);try{await request(`/user-feedback/${active}/messages`,{method:"POST",body:JSON.stringify({body_html:reply})});setReply("");await openTicket(active);await load();}catch(e){setError(e.message);}finally{setBusy(false);}}
  async function removeTicket(ticket){if(!window.confirm("Opravdu chceš tento podnět smazat?"))return;setBusy(true);try{await request(`/user-feedback/${ticket.id}`,{method:"DELETE"});setActive(null);setDetail(null);await load();}catch(e){setError(e.message);}finally{setBusy(false);}}
  function editTicket(ticket){setActive(ticket.id);setTitle(ticket.title);setBody(ticket.body_html);setUrl(ticket.direct_url||"");setCategory(ticket.category||"other");setKind(ticket.kind);setEditing(true);setDetail(null);}
  return <div className="iu-user-feedback">
    <div className="iu-feedback-choice"><button className={kind==="issue"?"active":""} onClick={()=>{setKind("issue");setActive(null);setDetail(null);setEditing(false);}}>⚑ Stížnosti a problémy</button><button className={kind==="idea"?"active":""} onClick={()=>{setKind("idea");setActive(null);setDetail(null);setEditing(false);}}>✧ Nápady a návrhy</button></div>
    {!detail&&<form className="iu-feedback-form" onSubmit={submit}>
      <h2>{editing?"Upravit podnět":kind==="issue"?"Nahlásit problém":"Navrhnout vylepšení"}</h2>
      <label>Název<input value={title} onChange={e=>setTitle(e.target.value)} maxLength={180} required placeholder="Stručně popiš, čeho se podnět týká"/></label>
      <label>Oblast<select value={category} onChange={e=>setCategory(e.target.value)}><option value="other">Ostatní</option><option value="books">Knihy</option><option value="music">Hudba</option><option value="videos">Filmotéka</option><option value="community">Komunita</option><option value="account">Účet</option><option value="mobile">Mobilní zobrazení</option></select></label>
      <label>Popis</label><RichTextEditor value={body} onChange={setBody} minHeight={190} placeholder="Popiš problém nebo svůj nápad. Můžeš vložit obrázky, audio, video i odkazy."/>
      <label>Přímý odkaz (nepovinné)<input type="url" value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://…"/></label>
      <div className="iu-feedback-actions"><button disabled={busy||!body.replace(/<[^>]*>/g,"").trim()}>{busy?"Odesílám…":editing?"Uložit změny":"Odeslat podnět"}</button>{editing&&<button type="button" className="secondary" onClick={resetForm}>Zrušit úpravy</button>}</div>
    </form>}
    {error&&<p className="iu-feedback-error">{error}</p>}{notice&&<p className="iu-feedback-notice">{notice}</p>}
    <section className="iu-feedback-list"><h2>Moje podněty</h2>{tickets.length===0?<p>Zatím jsi žádný podnět neposlal/a.</p>:tickets.map(t=><article key={t.id} className="iu-feedback-ticket">
      <button className="iu-feedback-ticket-head" onClick={()=>openTicket(t.id)}><span><b>{t.title}</b><small>{t.kind==="issue"?"Problém":"Nápad"} · {new Date(t.created_at).toLocaleString("cs-CZ")}</small></span><em className={`iu-feedback-status ${STATUS_CLASS[t.status]||""}`}>{STATUS[t.status]||t.status}</em></button>
      {active===t.id&&detail&&<div className="iu-feedback-thread"><FeedbackBody html={detail.body_html}/>{detail.direct_url&&<a href={detail.direct_url} target="_blank" rel="noreferrer">Otevřít přiložený odkaz ↗</a>}
        <div className="iu-feedback-messages">{(detail.messages||[]).map(m=><div key={m.id} className={`iu-feedback-message ${m.author_role}`}><small>{m.author_name} · {new Date(m.created_at).toLocaleString("cs-CZ")}</small><FeedbackBody html={m.body_html}/></div>)}</div>
        <form onSubmit={sendReply}><label>Soukromá zpráva administraci</label><RichTextEditor value={reply} onChange={setReply} minHeight={120} placeholder="Napiš doplňující informace…"/><button disabled={busy||!reply.replace(/<[^>]*>/g,"").trim()}>Odeslat zprávu</button></form>
        {t.status==="new"&&<div className="iu-feedback-actions"><button className="secondary" onClick={()=>editTicket(detail)}>Upravit podnět</button><button className="danger" onClick={()=>removeTicket(t)}>Smazat</button></div>}
      </div>}
    </article>)}</section>
  </div>;
}
