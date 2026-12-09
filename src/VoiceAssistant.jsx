import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Mic, MicOff, X, Send, Sparkles, MessageCircle, AudioLines, ChevronDown } from 'lucide-react';
import './voice-assistant.css';

const tool = (name, description, properties, required = []) => ({ type: 'function', name, description, parameters: { type: 'object', properties, required, additionalProperties: false } });
const tools = [
 tool('create_task','Create a task after collecting its title and a clear due date/time. Ask a follow-up if the time is missing.',{title:{type:'string'},description:{type:'string'},date:{type:'string',description:'YYYY-MM-DD'},time:{type:'string',description:'24-hour HH:mm'},priority:{type:'string',enum:['low','medium','high']},category:{type:'string'},tags:{type:'array',items:{type:'string'}},recurrence:{type:'string',enum:['none','daily','weekly','monthly']},remind:{type:'boolean'}},['title','date','time']),
 tool('create_subtask','Create a subtask under an existing parent task.',{parent:{type:'string'},title:{type:'string'},date:{type:'string'},time:{type:'string'}},['parent','title']),
 tool('update_task','Update a task identified by its exact title or id. Only include fields to change.',{task:{type:'string'},title:{type:'string'},description:{type:'string'},date:{type:'string'},time:{type:'string'},priority:{type:'string',enum:['low','medium','high']},category:{type:'string'},tags:{type:'array',items:{type:'string'}},recurrence:{type:'string',enum:['none','daily','weekly','monthly']},remind:{type:'boolean'},done:{type:'boolean'}},['task']),
 tool('delete_task','Delete a task. The app will ask the user for confirmation before deleting.',{task:{type:'string'}},['task']),
 tool('complete_task','Mark a task complete or incomplete.',{task:{type:'string'},done:{type:'boolean'}},['task']),
 tool('search_tasks','Search tasks using a phrase and optional filters.',{query:{type:'string'},date:{type:'string'},priority:{type:'string',enum:['low','medium','high']},category:{type:'string'},status:{type:'string',enum:['pending','completed','all']},sort:{type:'string',enum:['date','priority','title']}},[]),
 tool('get_schedule','Read tasks for a date range. Use YYYY-MM-DD dates.',{from:{type:'string'},to:{type:'string'}},[]),
 tool('get_reminders','List pending tasks with reminders enabled, ordered by due time.',{},[]),
 tool('get_productivity_insights','Summarise overdue tasks, important tasks, deadlines and realistic next actions.',{},[]),
 tool('navigate','Navigate to an application section.',{section:{type:'string',enum:['Today','All tasks','Upcoming','Important','Completed','Calendar','Settings']}},['section']),
 tool('set_reminder','Set or change a task reminder at its due time. Reminder delivery depends on device notification permission and platform support.',{task:{type:'string'},enabled:{type:'boolean'},date:{type:'string'},time:{type:'string'}},['task','enabled'])
];


const toGeminiSchema = (schema) => {
 if (Array.isArray(schema)) return schema.map(toGeminiSchema);
 if (!schema || typeof schema !== 'object') return schema;
 const out = {};
 for (const [key, value] of Object.entries(schema)) {
  if (key === 'type' && typeof value === 'string') out.type = value.toUpperCase();
  else if (key === 'properties') out.properties = Object.fromEntries(Object.entries(value || {}).map(([k, v]) => [k, toGeminiSchema(v)]));
  else if (key === 'items') out.items = toGeminiSchema(value);
  else if (['required', 'enum', 'description', 'format'].includes(key)) out[key] = value;
 }
 return out;
};
const geminiTools = [{ functionDeclarations: tools.map(({ name, description, parameters }) => ({ name, description, parameters: toGeminiSchema(parameters) })) }];

function findTask(tasks, query) {
 const q = String(query || '').trim().toLowerCase();
 if (!q) return { error: 'A task title is required.' };
 const exact = tasks.filter(t => t.id === query || t.title.toLowerCase() === q);
 if (exact.length === 1) return { task: exact[0] };
 const matches = tasks.filter(t => t.title.toLowerCase().includes(q));
 if (matches.length === 1) return { task: matches[0] };
 if (matches.length > 1) return { error: `More than one task matches: ${matches.map(t => t.title).join(', ')}. Ask the user which one they mean.` };
 return { error: `No task found matching “${query}”.` };
}

export default function VoiceAssistant({ tasks, onCreateTask, onUpdateTask, onDeleteTask, onNavigate, onToast, storageKey = 'daymark-ai-history', getAccessToken }) {
 const executeTool=async(name,args)=>{
  if(!args||typeof args!=='object'||Array.isArray(args))return {ok:false,error:'Invalid tool arguments.'};
  const allowedPriorities=['low','medium','high'];
  if(name==='create_task'){
   const title=String(args.title||'').trim(); if(!title||title.length>100)return {ok:false,error:'Task title must be between 1 and 100 characters.'};
   if(!/^\d{4}-\d{2}-\d{2}$/.test(args.date||'')||Number.isNaN(Date.parse(`${args.date}T12:00:00`))||new Date(`${args.date}T12:00:00`).toISOString().slice(0,10)!==args.date||!/^([01]\d|2[0-3]):[0-5]\d$/.test(args.time||''))return {ok:false,error:'A valid due date and time are required.'};
   if(tasksRef.current.some(t=>!t.done&&t.title.toLowerCase()===title.toLowerCase()&&t.date===args.date))return {ok:false,error:'A matching task already exists for that date. Ask whether the user wants to create another.'};
   const task={id:crypto.randomUUID(),title,description:String(args.description||'').slice(0,1000),date:args.date,time:args.time,priority:allowedPriorities.includes(args.priority)?args.priority:'medium',category:String(args.category||'Personal').slice(0,40),tags:Array.isArray(args.tags)?args.tags.slice(0,10).map(x=>String(x).slice(0,30)):[],recurrence:['daily','weekly','monthly'].includes(args.recurrence)?args.recurrence:'none',remind:args.remind!==false,done:false,notified:false};
   onCreateTask(task); return {ok:true,task,message:`Created “${title}” for ${args.date} at ${args.time}.`};
  }
  if(name==='create_subtask'){const parent=findTask(tasksRef.current,args.parent);if(parent.error)return {ok:false,error:parent.error};const title=String(args.title||'').trim();if(!title||title.length>100)return {ok:false,error:'A valid subtask title is required.'};const task={id:crypto.randomUUID(),title,description:'',date:args.date||parent.task.date,time:args.time||parent.task.time,priority:parent.task.priority,category:parent.task.category,done:false,remind:false,recurrence:'none',parentId:parent.task.id};onCreateTask(task);return {ok:true,task,message:`Added “${title}” under “${parent.task.title}”.`};}
  if(name==='update_task'||name==='complete_task'||name==='set_reminder'||name==='delete_task'){
   const found=findTask(tasksRef.current,args.task);if(found.error)return {ok:false,error:found.error};const t=found.task;
   if(name==='delete_task'){if(!window.confirm(`Delete “${t.title}”? This cannot be undone.`))return {ok:false,cancelled:true,message:'Deletion cancelled. The task was not deleted.'};onDeleteTask(t.id);return {ok:true,message:`Deleted “${t.title}”.`};}
   let patch={};
   if(name==='complete_task'){patch.done=args.done!==false;if(patch.done&&t.recurrence&&t.recurrence!=='none'){const next=new Date(`${t.date}T12:00:00`);if(t.recurrence==='daily')next.setDate(next.getDate()+1);if(t.recurrence==='weekly')next.setDate(next.getDate()+7);if(t.recurrence==='monthly')next.setMonth(next.getMonth()+1);const nextDate=next.toISOString().slice(0,10);onCreateTask({...t,id:crypto.randomUUID(),date:nextDate,done:false,notified:false,parentId:undefined});}}
   else if(name==='set_reminder'){patch.remind=Boolean(args.enabled);if(args.date){if(!/^\d{4}-\d{2}-\d{2}$/.test(args.date)||Number.isNaN(Date.parse(`${args.date}T12:00:00`)))return {ok:false,error:'Invalid reminder date.'};patch.date=args.date;}if(args.time){if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(args.time))return {ok:false,error:'Invalid reminder time.'};patch.time=args.time;}}
   else {for(const k of ['title','description','date','time','category','tags','recurrence','remind','done'])if(args[k]!==undefined)patch[k]=args[k];if(args.priority!==undefined){if(!allowedPriorities.includes(args.priority))return {ok:false,error:'Invalid priority.'};patch.priority=args.priority;}if(patch.title!==undefined)patch.title=String(patch.title).trim().slice(0,100);if(patch.description!==undefined)patch.description=String(patch.description).slice(0,1000);if(patch.date!==undefined&&(!/^\d{4}-\d{2}-\d{2}$/.test(patch.date)||Number.isNaN(Date.parse(`${patch.date}T12:00:00`))))return {ok:false,error:'Invalid date.'};if(patch.time!==undefined&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(patch.time))return {ok:false,error:'Invalid time.'};}
   onUpdateTask(t.id,patch);return {ok:true,task:{...t,...patch},message:`Updated “${t.title}”.`};
  }
  if(name==='search_tasks'){
   let found=[...tasksRef.current];if(args.query)found=found.filter(t=>`${t.title} ${t.description||''}`.toLowerCase().includes(String(args.query).toLowerCase()));if(args.date)found=found.filter(t=>t.date===args.date);if(args.priority)found=found.filter(t=>t.priority===args.priority);if(args.category)found=found.filter(t=>t.category.toLowerCase()===String(args.category).toLowerCase());if(args.status==='pending')found=found.filter(t=>!t.done);if(args.status==='completed')found=found.filter(t=>t.done);if(args.sort==='priority')found.sort((a,b)=>({high:0,medium:1,low:2}[a.priority]-{high:0,medium:1,low:2}[b.priority]));else if(args.sort==='title')found.sort((a,b)=>a.title.localeCompare(b.title));else found.sort((a,b)=>(`${a.date}T${a.time}`).localeCompare(`${b.date}T${b.time}`));return {ok:true,count:found.length,tasks:found.slice(0,40)};
  }
  if(name==='get_schedule'){const from=args.from||new Date().toISOString().slice(0,10);const to=args.to||from;return {ok:true,tasks:tasksRef.current.filter(t=>t.date>=from&&t.date<=to).sort((a,b)=>(`${a.date}T${a.time}`).localeCompare(`${b.date}T${b.time}`))};}
  if(name==='get_reminders'){return {ok:true,reminders:tasksRef.current.filter(t=>t.remind&&!t.done).sort((a,b)=>(`${a.date}T${a.time}`).localeCompare(`${b.date}T${b.time}`))};}
  if(name==='get_productivity_insights'){const today=new Date().toISOString().slice(0,10);const currentTasks=tasksRef.current;const pending=currentTasks.filter(t=>!t.done);return {ok:true,today,pending:pending.length,overdue:pending.filter(t=>t.date<today),important:pending.filter(t=>t.priority==='high'),todayTasks:pending.filter(t=>t.date===today),upcoming:pending.filter(t=>t.date>today).sort((a,b)=>(`${a.date}T${a.time}`).localeCompare(`${b.date}T${b.time}`)).slice(0,10)};}
  if(name==='navigate'){onNavigate(args.section);return {ok:true,message:`Opened ${args.section}.`};}
  return {ok:false,error:'Unknown action.'};
 };

 const [open,setOpen]=useState(false); const [status,setStatus]=useState('idle'); const [messages,setMessages]=useState(()=>{try{return JSON.parse(localStorage.getItem(storageKey)||'[]')}catch{return []}}); const [draft,setDraft]=useState(''); const [transcript,setTranscript]=useState(''); const [error,setError]=useState('');
 const [voiceActive,setVoiceActive]=useState(false);
 const tasksRef=useRef(tasks); tasksRef.current=tasks;
 const messagesEnd=useRef(null); const busyRef=useRef(false); const voiceModeRef=useRef(false);
 const recognitionRef=useRef(null); const speakingRef=useRef(false); const restartTimerRef=useRef(null);
 const historyRef=useRef([]); const skipSaveRef=useRef(true);
 useEffect(()=>{
  skipSaveRef.current=true;
  let saved=[];try{saved=JSON.parse(localStorage.getItem(storageKey)||'[]');}catch{}
  setMessages(Array.isArray(saved)?saved:[]);
  historyRef.current=(Array.isArray(saved)?saved:[]).filter(m=>['user','assistant'].includes(m.role)).slice(-30).map(m=>({role:m.role==='assistant'?'model':'user',parts:[{text:String(m.content||'')}]}));
 },[storageKey]);
 useEffect(()=>{if(skipSaveRef.current){skipSaveRef.current=false;return;}localStorage.setItem(storageKey,JSON.stringify(messages.slice(-80)));},[messages,storageKey]);
 useEffect(()=>{messagesEnd.current?.scrollIntoView({behavior:'smooth'});},[messages,open]);
 const addMessage=(role,content)=>setMessages(old=>[...old,{id:crypto.randomUUID(),role,content,at:Date.now()}]);
 const contextText=()=>JSON.stringify(tasksRef.current.map(({id,title,description,date,time,priority,category,done,remind,tags,recurrence,parentId})=>({id,title,description,date,time,priority,category,done,remind,tags,recurrence,parentId})));
 const systemInstruction=()=>`You are Mothaker (مُذَكِّر), Daymark’s concise, helpful productivity assistant. The current local date is ${new Date().toLocaleDateString('en-CA')}. Use the user's real task data and provided functions. Never invent tasks or claim an action succeeded until its function result confirms it. Ask a follow-up if a task's date or time is unclear. Before deleting a task, explain what will be deleted; the app will also ask for confirmation. Interpret relative dates from today's date. Keep replies brief and natural, especially when speaking. Current task snapshot: ${contextText()}`;
 const callGemini=async(contents)=>{
  const accessToken=await getAccessToken?.();
  if(!accessToken)throw new Error('Your sign-in session has expired. Sign in again to use Mothaker.');
  const apiBaseUrl=(import.meta.env.VITE_API_URL||'').replace(/\/$/,'');
  const response=await fetch(`${apiBaseUrl}/api/gemini/chat`,{method:'POST',headers:{'Content-Type':'application/json','Authorization':`Bearer ${accessToken}`},body:JSON.stringify({contents,systemInstruction:systemInstruction(),tools:geminiTools})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok){const detail=data.hint?`\n${data.hint}`:'';const code=data.status?` (HTTP ${data.status})`:'';throw new Error(`${data.error||'Gemini could not complete the request.'}${code}${detail}`);}
  return data;
 };
 const stopListening=()=>{try{recognitionRef.current?.stop();}catch{}recognitionRef.current=null;};
 const startListening=()=>{
  const SpeechRecognition=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!voiceModeRef.current||busyRef.current||speakingRef.current||!SpeechRecognition)return;
  stopListening();
  const recognition=new SpeechRecognition();recognition.lang=navigator.language||'en-GB';recognition.continuous=false;recognition.interimResults=true;recognition.maxAlternatives=1;
  let finalText='';
  recognition.onstart=()=>setStatus('listening');
  recognition.onresult=(event)=>{let interim='';for(let i=event.resultIndex;i<event.results.length;i++){const piece=event.results[i][0]?.transcript||'';if(event.results[i].isFinal)finalText+=piece;else interim+=piece;}setTranscript(interim||finalText);if(finalText.trim()){const value=finalText.trim();finalText='';setTranscript('');stopListening();sendText(value,true);}};
  recognition.onerror=(event)=>{if(event.error!=='no-speech'&&event.error!=='aborted'){setError(`Microphone: ${event.error}. You can still type a message.`);if(['not-allowed','service-not-allowed','audio-capture'].includes(event.error)){voiceModeRef.current=false;setVoiceActive(false);}}};
  recognition.onend=()=>{if(recognitionRef.current===recognition)recognitionRef.current=null;setTranscript('');if(voiceModeRef.current&&!busyRef.current&&!speakingRef.current){clearTimeout(restartTimerRef.current);restartTimerRef.current=setTimeout(startListening,700);}};
  recognitionRef.current=recognition;
  try{recognition.start();}catch{setError('Could not start the microphone. Check browser permissions.');voiceModeRef.current=false;setVoiceActive(false);}
 };
 const speakResponse=(text)=>{
  if(!voiceModeRef.current||!('speechSynthesis' in window)||!text){setStatus('idle');if(voiceModeRef.current)restartTimerRef.current=setTimeout(startListening,250);return;}
  window.speechSynthesis.cancel();const utterance=new SpeechSynthesisUtterance(text);utterance.rate=1;utterance.pitch=1;
  utterance.onstart=()=>{speakingRef.current=true;setStatus('speaking');};
  utterance.onend=()=>{speakingRef.current=false;if(voiceModeRef.current)startListening();else setStatus('idle');};
  utterance.onerror=()=>{speakingRef.current=false;if(voiceModeRef.current)startListening();else setStatus('idle');};
  window.speechSynthesis.speak(utterance);
 };
 const processTurn=async()=>{
  if(busyRef.current)return;busyRef.current=true;setStatus('thinking');setError('');
  try{
   let finished=false;let finalText='';let rounds=0;
   while(!finished&&rounds<6){rounds++;const data=await callGemini(historyRef.current);const candidate=data.candidates?.[0];const modelContent=candidate?.content;
    if(!modelContent?.parts?.length)throw new Error(data.promptFeedback?.blockReason?`Gemini blocked this request: ${data.promptFeedback.blockReason}`:'Gemini returned an empty response. Try again.');
    historyRef.current.push(modelContent);
    const calls=modelContent.parts.filter(part=>part.functionCall?.name);
    if(calls.length){setStatus('thinking');const responses=[];for(const part of calls){const call=part.functionCall;let result;try{result=await executeTool(call.name,call.args||{});}catch(err){result={ok:false,error:err.message||'The action failed.'};}responses.push({functionResponse:{name:call.name,response:result}});}historyRef.current.push({role:'user',parts:responses});continue;}
    finalText=modelContent.parts.map(part=>part.text||'').filter(Boolean).join('\n').trim();finished=true;
   }
   if(!finished)throw new Error('Gemini made too many consecutive tool calls. Please try a simpler request.');
   if(!finalText)finalText='Done. Is there anything else you would like me to help with?';
   historyRef.current=historyRef.current.slice(-36);addMessage('assistant',finalText);speakResponse(finalText);
  }catch(err){setError(err.message||'Could not reach Gemini.');setStatus('idle');if(voiceModeRef.current)restartTimerRef.current=setTimeout(startListening,300);}
  finally{busyRef.current=false;}
 };
 const sendText=(value=draft,fromVoice=false)=>{
  const text=String(value||'').trim();if(!text||busyRef.current)return;
  if(!fromVoice)setDraft('');stopListening();setTranscript('');addMessage('user',text);historyRef.current.push({role:'user',parts:[{text}]});processTurn();
 };
 const startVoice=()=>{
  const SpeechRecognition=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SpeechRecognition){setError('Voice input is not supported by this browser. You can still chat by typing. Try Chrome on Android.');return;}
  voiceModeRef.current=true;setVoiceActive(true);setError('');startListening();
 };
 const stopVoice=()=>{voiceModeRef.current=false;setVoiceActive(false);clearTimeout(restartTimerRef.current);stopListening();if('speechSynthesis'in window)window.speechSynthesis.cancel();speakingRef.current=false;setStatus('idle');};
 useEffect(()=>()=>{voiceModeRef.current=false;clearTimeout(restartTimerRef.current);stopListening();if('speechSynthesis'in window)window.speechSynthesis.cancel();},[]);
 const stateLabel={idle:'Ready when you are',connecting:'Connecting…',listening:'Listening',thinking:'Thinking',speaking:'Speaking'}[status];
 return <>
  <button className="ai-fab" onClick={()=>setOpen(v=>!v)} aria-label="Open Mothaker AI assistant"><Sparkles size={21}/><span className="ai-fab-pulse"/></button>
  {open&&createPortal(<div className="ai-panel" role="dialog" aria-label="Mothaker AI assistant"><div className="ai-panel-head"><div className="ai-avatar"><Sparkles size={18}/></div><div className="ai-heading"><b>Mothaker مُذَكِّر</b><span><i className={`state-dot ${status}`}/>{stateLabel}</span></div><button className="ai-close" onClick={()=>{stopVoice();setOpen(false);}} aria-label="Close assistant"><ChevronDown size={19}/></button></div>
   <div className="ai-voice-stage"><div className={`ai-orb ${status}`}><AudioLines size={27}/></div><b>{status==='listening'?'I’m listening':status==='thinking'?'Thinking it through':status==='speaking'?'I’m speaking':'Your AI productivity assistant'}</b><span>{voiceActive?'Speak naturally. I’ll listen after each reply.':'Ask me to plan your day or manage a task.'}</span><div className={`ai-wave ${status}`} aria-hidden="true">{Array.from({length:24},(_,i)=><i key={i}/>)}</div>
    <div className="ai-controls">{voiceActive?<button className="ai-stop" onClick={stopVoice}><MicOff size={16}/> End voice chat</button>:<button className="ai-start" onClick={startVoice}><Mic size={17}/> Start voice chat</button>}</div>
   </div>
   {error&&<div className="ai-error">{error}<button onClick={()=>setError('')}><X size={13}/></button></div>}
   {transcript&&<div className="ai-live-transcript"><span>Listening</span>{transcript}</div>}
   <div className="ai-messages">{messages.length===0?<div className="ai-empty"><MessageCircle size={20}/><b>What can I help you with?</b><p>Try “What are my most important tasks today?”</p></div>:messages.slice(-30).map(m=><div key={m.id} className={`ai-message ${m.role}`}><span>{m.role==='assistant'?'Mothaker':'You'}</span><p>{m.content}</p></div>)}<div ref={messagesEnd}/></div>
   <form className="ai-composer" onSubmit={e=>{e.preventDefault();sendText();}}><input value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Ask Mothaker anything…" aria-label="Message Mothaker"/><button type="submit" disabled={!draft.trim()||busyRef.current} aria-label="Send message"><Send size={17}/></button></form>
   <div className="ai-footnote">Powered by Google Gemini. Voice uses your browser’s speech recognition and speech synthesis. <button onClick={()=>{setMessages([]);historyRef.current=[];localStorage.removeItem(storageKey);}}>Clear history</button></div>
  </div>,document.body)}
 </>;
}
