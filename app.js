const $=id=>document.getElementById(id)
const icons={
folder:'<path fill="#ffce41" d="M1 5h8l2 2h12v13H1z"/><path fill="#fff292" d="M1 20l3-10h19l-2 10z"/>',
inbox:'<path fill="#ffce46" d="M2 15L6 6h12l4 9v6H2z"/><path fill="white" d="M6 2h12v14H6z"/><path stroke="#3465bc" d="M8 6h8M8 9h8M8 12h6"/><path fill="#ffc436" d="M2 14h6v3h8v-3h6v7H2z"/>',
calendar:'<path fill="white" d="M2 4h20v17H2z"/><path fill="#ed4740" d="M2 4h20v5H2z"/><path d="M7 2v4m10-4v4M8 9v12m7-12v12M2 13h20M2 17h20"/>',
add:'<path fill="white" d="M3 2h11l5 5v15H3z"/><path fill="#30ba42" d="M13 9h4v5h5v4h-5v5h-4v-5H8v-4h5z"/>',
edit:'<path fill="#ffd131" d="M2 22l2-7L17 2l5 5L9 20z"/><path fill="#ff9988" d="M14 5l3-3 5 5-3 3z"/>',
del:'<path fill="#e43b2f" d="M2 6l4-4 6 6 6-6 4 4-6 6 6 6-4 4-6-6-6 6-4-4 6-6z"/>'}
const icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24" stroke="#222" fill="none" shape-rendering="crispEdges">'+icons[k]+'</svg>'
document.querySelectorAll('[data-icon]').forEach(el=>{
 if(el.tagName==='I')el.outerHTML=icon(el.dataset.icon)
 else el.insertAdjacentHTML('afterbegin',icon(el.dataset.icon))
})
const workspace=/^#[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(location.hash)?location.hash.slice(1):localStorage.pm05||crypto.randomUUID()
localStorage.pm05=workspace
history.replaceState(null,'',location.pathname)
const endpoint='https://fgomaujsdblpzxhnnqrg.supabase.co/rest/v1/pm05_entries'
const headers={apikey:'sb_publishable_JOUqLZDnfGu_yCa6k6FVDQ_AYwpr72i','x-pm05':workspace,'Content-Type':'application/json',Prefer:'return=representation'}
let items=[],page=0,selected,editing,busy=false
const tabs=[...document.querySelectorAll('.view')]
$('today').textContent=new Date().toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',year:'numeric'})
$('account').hidden=false
$('account').style.display='flex'

$('account').textContent='Sync devices'
$('account').onclick=()=>{
 const link=location.origin+location.pathname+'#'+workspace
 const qr=qrcode(0,'M')
 qr.addData(link)
 qr.make()
 $('qr').innerHTML=qr.createSvgTag(5,20)
 $('copy').textContent='Copy private link'
 $('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText(link);$('copy').textContent='Copied'}
  catch{prompt('Private workspace link',link)}
 }
 $('pair').showModal()
}
window.addEventListener('hashchange',()=>{if(location.hash)location.reload()})

const projectName=$('projectName')
const projects=()=>items.filter(x=>x.is_project).sort((a,b)=>a.title.localeCompare(b.title))
const locationOf=x=>x.project_id||0
const entries=where=>items.filter(x=>!x.is_project&&!x.is_document&&locationOf(x)===where)
const drafts=new Map()
const collapsedProjects=new Set()
function beginProject(){
 $('projectBox').scrollTop=0
 projectName.focus()
}
function cancelProject(){projectName.value=''}
const hasProject=()=>items.some(x=>x.is_project&&x.id===page)
const viewKey='pm05-view-'+workspace
let docsOpen=false,agendaOpen=false,activeDoc,docDirty=false,docTimer,docWrite
const documents=()=>items.filter(x=>x.is_document&&x.project_id===page)
function rememberView(){
 localStorage.setItem(viewKey,JSON.stringify({page,docsOpen,agendaOpen}))
}
async function setView(view){
 if(docsOpen&&!await saveDocument())return
 if(view==='docs'&&!hasProject())return
 cancelAudio()
 docsOpen=view==='docs'
 agendaOpen=view==='gantt'
 selected=null
 $('list').scrollTop=0
 rememberView()
 render()
 if(docsOpen)closeDocument()
}
$('agenda').onclick=()=>setView(agendaOpen?'tasks':'gantt')
$('docs').onclick=()=>setView(docsOpen?'tasks':'docs')
function closeDocument(){
 activeDoc=undefined
 $('docPanel').hidden=true
 renderDocs()
}
$('closeDoc').onclick=async()=>{if(await saveDocument())closeDocument()}
function showDocument(doc){
 $('docPanel').hidden=false
 activeDoc=doc
 $('docTitle').placeholder='Untitled document'
 $('docTitle').value=doc?.title||''
 loadSheet(doc?.notes||'')
 loadDocument(doc?.notes||'')
 editor.root.scrollTop=0
 renderDocs()
}
function renderDocs(){
 const docs=documents()
 $('deleteDoc').disabled=busy||!activeDoc
 $('count').textContent=docs.length+(docs.length===1?' document':' documents')
 const links=$('docLinks')
 links.replaceChildren()
 for(const doc of docs){
  const link=document.createElement('a')
  link.href='#doc-'+doc.id
  link.textContent=doc.title
  if(doc.id===activeDoc?.id)link.setAttribute('aria-current','page')
  link.onclick=async e=>{
   e.preventDefault()
   if(!await saveDocument())return
   const current=documents().find(x=>x.id===doc.id)
   if(current)showDocument(current)
  }
  links.append(link)
 }
}
function documentChanged(){
 docDirty=true
 $('mode').textContent='Editing…'
 clearTimeout(docTimer)
 docTimer=setTimeout(saveDocument,450)
}
$('docTitle').oninput=documentChanged
async function saveDocument(){
 clearTimeout(docTimer)
 if(docWrite)return (await docWrite)&&saveDocument()
 if(!docDirty)return true
 if(!hasProject()||(activeDoc&&activeDoc.project_id!==page))return false
 if(busy)return false
 const title=$('docTitle').value.trim()
 const text=editor.getText().trim()
 docDirty=false
 if(!activeDoc&&!title&&!text&&!sheet)return true
 linkAddresses()
 const data={title:title||text.split('\n')[0].slice(0,80)||'Untitled document',notes:richPrefix+JSON.stringify(documentOps())}
 const id=activeDoc?.id||crypto.randomUUID()
 docWrite=activeDoc?request('PATCH',data,id):request('POST',{...data,workspace,id,bucket:0,project_id:page,is_document:true})
 const ok=await docWrite
 docWrite=null
 if(!ok){docDirty=true;return false}
 activeDoc=items.find(x=>x.id===id)
 if(!docDirty&&!title)$('docTitle').placeholder=activeDoc.title
 selected=null
 renderDocs()
 return docDirty?saveDocument():true
}
$('deleteDoc').onclick=async()=>{
 if(busy||!activeDoc)return
 const id=activeDoc.id
 if(!await saveDocument()||activeDoc?.id!==id)return
 if(!confirm('Delete “'+activeDoc.title+'”? This cannot be undone.'))return
 $('docBar').inert=true
 editor.enable(false)
 try{
  if(await request('DELETE',undefined,id)){
   closeDocument()
  }
 }finally{
  editor.enable()
  $('docBar').inert=false
 }
}
$('newDoc').onclick=async()=>{
 if(!await saveDocument())return
 showDocument()
 $('docTitle').focus()
}
$('projectBox').onclick=async e=>{
 if(e.target.closest('button,input')||page===0)return
 if(docsOpen&&!await saveDocument())return
 navigate(0)
}
async function prepareAction(){
 if(docsOpen&&!await saveDocument())return false
 return !busy
}
async function addProject(){
 const title=projectName.value.trim()
 if(!title){beginProject();return}
 if(projectName.readOnly||!await prepareAction())return
 const id=crypto.randomUUID()
 projectName.readOnly=true
 const ok=await request('POST',{workspace,id,title,bucket:0,is_project:true})
 projectName.readOnly=false
 if(ok){cancelProject();navigate(id)}
}
projectName.onkeydown=e=>{
 if(e.isComposing)return
 if(e.key==='Escape')cancelProject()
 if(e.key==='Enter'){e.preventDefault();addProject()}
}
async function addTask(project){
 const title=drafts.get(project.id)?.trim()
 if(!await prepareAction())return
 collapsedProjects.delete(project.id)
 navigate(project.id)
 if(!title){taskField(project.id)?.focus();return}
 drafts.delete(project.id)
 const ok=await request('POST',{workspace,id:crypto.randomUUID(),project_id:project.id,bucket:0,title:taskTitle(title),due:today()})
 if(!ok){drafts.set(project.id,title);render()}
 taskField(project.id)?.focus({preventScroll:true})
}
function taskField(id){
 return [...document.querySelectorAll('.taskDraft')].find(el=>el.dataset.project===id)
}
const menu=$('itemMenu')
function closeMenu(){menu.hidden=true}
function showMenu(e,choices){
 e.preventDefault()
 e.stopPropagation()
 hideDayNote()
 menu.replaceChildren()
 for(const [label,action] of choices){
  const button=document.createElement('button')
  button.setAttribute('role','menuitem')
  button.textContent=label
  button.onclick=()=>{closeMenu();action()}
  menu.append(button)
 }
 menu.hidden=false
 menu.style.left=Math.max(4,Math.min(e.clientX,innerWidth-menu.offsetWidth-5))+'px'
 menu.style.top=Math.max(4,Math.min(e.clientY,innerHeight-menu.offsetHeight-5))+'px'
 menu.firstChild.focus({preventScroll:true})
}
document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target))closeMenu()})
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeMenu()})
window.addEventListener('resize',closeMenu)
document.addEventListener('scroll',closeMenu,true)
projectName.oncontextmenu=e=>showMenu(e,[['Add project',addProject]])
$('projectBox').oncontextmenu=e=>showMenu(e,[['Add project',beginProject]])
async function editProject(project){
 if(!await prepareAction())return
 const title=prompt('Project name',project.title)?.trim()
 if(title&&title!==project.title)await request('PATCH',{title},project.id)
}
async function deleteProject(project){
 if(!await prepareAction())return
 if(!confirm('Permanently delete “'+project.title+'” including all its tasks, notes and documents?'))return
 if(await request('DELETE',undefined,project.id)){
  drafts.delete(project.id)
  collapsedProjects.delete(project.id)
  if(page===project.id){docsOpen=false;navigate(0)}
 }
}
function taskMenu(e,task){
 const project=projects().find(p=>p.id===task.project_id)
 const actions=[]
 if(project)actions.push(['Add task',()=>addTask(project)])
 actions.push(['Edit task',async()=>{
  if(!await prepareAction())return
  if(docsOpen||page!==locationOf(task))navigate(locationOf(task))
  openEntry(task)
 }],['Delete task',async()=>{
  if(await prepareAction()&&confirm('Delete “'+taskTitle(task.title)+'” and all its notes? This cannot be undone.'))await request('DELETE',undefined,task.id)
 }])
 showMenu(e,actions)
}
function navigate(where){
 const changed=page!==where
 if(docsOpen&&!items.some(p=>p.is_project&&p.id===where))return
 cancelAudio()
 if(page!==where){
  capture.value=''
  hint.textContent=''
  resetDate()
 }
 page=where
 rememberView()
 if(docsOpen&&changed)closeDocument()
 $('list').scrollTop=0
 selected=null
 render()
}
function navigation(button,where){
 button.classList.toggle('active',page===where)
 button.setAttribute('aria-pressed',page===where)
 const currentProject=typeof where==='string'&&page===where&&!docsOpen
 if(currentProject)button.title=agendaOpen?'Click again to show all projects':'Click again to deselect'
 button.onclick=async()=>{
  if(docsOpen&&!await saveDocument())return
  if(!collapsedProjects.delete(where))collapsedProjects.add(where)
  navigate(currentProject?0:where)
 }
 target(button,x=>move(x,where,where===1?x.due||today():x.due))
}
function projectColors(list){
 const colors=new Map()
 const hues=[]
 for(const {id} of [...list].sort((a,b)=>String(a.created).localeCompare(String(b.created))||a.id.localeCompare(b.id))){
  let hue=parseInt(id.slice(0,8),16)/4294967296*360
  const gap=Math.min(45,160/(hues.length||1))
  for(let i=0;i<360 && hues.some(h=>Math.abs((hue-h+540)%360-180)<gap);i++)hue=(hue+137)%360
  hues.push(hue)
  colors.set(id,'hsl('+hue+' 85% 75%)')
 }
 return colors
}
function projectBranch(project,color){
 const group=document.createElement('div')
 group.className='branch'
 group.style.setProperty('--project-color',color)
 const tasks=entries(project.id).sort(taskOrder)
 const head=document.createElement('div')
 head.className='projectHead'
 const button=document.createElement('button')
 button.className='project'
 const label=document.createElement('span')
 label.textContent=project.title
 button.append(label)
 navigation(button,project.id)
 button.oncontextmenu=e=>showMenu(e,[
  ['Add project',addProject],['Add task',()=>addTask(project)],
  ['Edit project',()=>editProject(project)],['Delete project',()=>deleteProject(project)]
 ])
 head.append(button)
 const children=document.createElement('ul')
 children.hidden=collapsedProjects.has(project.id)
 button.setAttribute('aria-expanded',!children.hidden)
 children.setAttribute('aria-label',project.title+' tasks')
 const blank=document.createElement('li')
 const field=document.createElement('input')
 field.className='taskDraft'
 field.placeholder=' '
 field.dataset.project=project.id
 field.maxLength=200
 field.setAttribute('aria-label','New task for '+project.title)
 field.value=drafts.get(project.id)||''
 field.oninput=()=>drafts.set(project.id,field.value)
 field.onkeydown=e=>{
  if(e.isComposing)return
  if(e.key==='Enter'){e.preventDefault();addTask(project)}
  if(e.key==='Escape'){field.value='';drafts.delete(project.id)}
 }
 field.oncontextmenu=e=>showMenu(e,[['Add task',()=>addTask(project)]])
 blank.append(field)
 for(const task of tasks){
  const li=document.createElement('li')
  const link=document.createElement('button')
  link.className='childTask'+(task.done?' complete':'')
  link.textContent=taskTitle(task.title)
  link.oncontextmenu=e=>taskMenu(e,task)
  link.onclick=async()=>{
   if(!await prepareAction())return
   navigate(project.id)
   selected=task
   render()
   $('list').querySelector('.selected')?.scrollIntoView({block:'nearest'})
  }
  li.append(link)
  children.append(li)
 }
 children.append(blank)
 group.append(head,children)
 return group
}
function render(){
 agendaDay=today()
 tabs.forEach(navigation)
 const focused=document.activeElement
 const container=$('projects')
 container.replaceChildren()
 const allProjects=projects()
 const colors=projectColors(allProjects)
 for(const project of allProjects)container.append(projectBranch(project,colors.get(project.id)))
 if(focused.classList.contains('taskDraft')){
  const field=taskField(focused.dataset.project)
  field?.focus({preventScroll:true})
  field?.setSelectionRange(focused.selectionStart,focused.selectionEnd)
 }
 const isCalendar=page===1
 const canAdd=hasProject()
 if(!canAdd&&recognition)cancelAudio()
 hideDayNote()
 $('agenda').setAttribute('aria-pressed',agendaOpen)
 $('quick').hidden=!canAdd||docsOpen
 $('addGanttTask').hidden=!agendaOpen
 $('addGanttTask').disabled=busy
 capture.placeholder=agendaOpen?'New task':'Tap to speak'
 capture.setAttribute('aria-label',agendaOpen?'New task':'Tap to speak, tap again to stop')
 $('docs').disabled=busy||!canAdd
 $('docs').title=canAdd?'':'Select a project to open Docs'
 $('docs').setAttribute('aria-pressed',docsOpen)
 $('del').disabled=busy||noteSaving
 $('add').disabled=busy||!canAdd
 const rows=entries(page)
 rows.sort(taskOrder)
 $('count').textContent=''
 const list=$('list')
 if(list.contains($('quick')))list.before($('quick'))
 list.replaceChildren()
 list.classList.toggle('agenda',agendaOpen)
 list.classList.toggle('calendar',isCalendar&&!agendaOpen)
 list.ondragover=list.ondrop=null
 list.hidden=docsOpen
 $('rich').hidden=!docsOpen
 if(docsOpen)return renderDocs()
 if(agendaOpen){
  renderAgenda(list)
  if(canAdd)list.insertBefore($('quick'),list.querySelector('.chartKey'))
  return
 }
 if(isCalendar)return calendar(list,rows)
 target(list,x=>move(x,page,x.due))
 if(!rows.length)list.innerHTML='<div class="empty">'+(canAdd?'Tap above to speak. Tap again to stop.':'Select a project to get started.')+'</div>'
 for(const x of rows)appendEntry(list,x)
}
const taskTitle=text=>text.replace(/\p{L}/u,letter=>letter.toUpperCase())
function appendEntry(list,x){
  const row=document.createElement('div')
  row.className='row'+(selected===x?' selected':'')
  row.tabIndex=0
  row.innerHTML='<input type="checkbox" aria-label="Completed"><span></span><time></time>'
  const [check,name,date]=row.children
  name.textContent=taskTitle(x.title)
  name.classList.toggle('done',x.done)
  name.title=x.notes
  if(x.due)bindDate(date,x.due)
  if(x.due&&!agendaOpen){
   const due=new Date(x.due+'T12:00')
   const month=due.toLocaleDateString('en-US',{month:'short'})
   const weekday=due.toLocaleDateString('en-US',{weekday:'short'})
   date.dateTime=x.due
   const parts=[month,due.getDate(),weekday,daysLabel(daysUntil(x.due))]
   date.className='taskDate'
   date.setAttribute('aria-label',parts.join(' '))
   for(const part of parts){
    const cell=document.createElement('span')
    cell.textContent=part
    date.append(cell)
   }
  }else date.textContent='—'
  check.checked=x.done
  check.disabled=busy
  check.onclick=e=>e.stopPropagation()
  check.onchange=()=>request('PATCH',{done:check.checked},x.id)
  row.oncontextmenu=e=>taskMenu(e,x)
  row.onclick=()=>{
   selected=x
   list.querySelector('.selected')?.classList.remove('selected')
   row.classList.add('selected')
  }
  row.onkeydown=e=>{if(e.key==='Enter')openEntry(x)}
  row.draggable=true
  row.ondragstart=e=>{
   dragged=x
   e.dataTransfer.setData('text/plain',taskTitle(x.title))
   e.dataTransfer.effectAllowed='move'
  }
  row.ondragend=clearDrag
  target(row,(source,e)=>move(source,locationOf(x),source.due,x,e.clientY>row.getBoundingClientRect().top+row.offsetHeight/2),
   source=>source.due===x.due&&locationOf(source)===locationOf(x))
  list.append(row)
}
let noteTaskId,noteSaving=false
const noteText=$('noteText')
function taskNotes(task){
 const notes=task.task_notes||[]
 return task.notes?.trim()?[...notes,{body:task.notes}]:notes
}
function renderNotes(){
 const task=items.find(x=>x.id===noteTaskId)
 $('saveNote').disabled=noteSaving||!task
 $('noteHeading').textContent='Notes ('+(task?taskNotes(task).length:0)+')'
 $('history').replaceChildren()
 if(!task)return
 const history=$('history')
 history.replaceChildren()
 for(const note of task.task_notes||[]){
  const card=document.createElement('div')
  const date=document.createElement('time')
  date.textContent=note.created?new Date(note.created).toLocaleString():'Original note'
  const body=document.createElement('p')
  body.textContent=note.body
  card.append(date,body)
  history.append(card)
 }
}
$('saveNote').onclick=saveNote
async function saveNote(){
 const body=noteText.value.trim()
 if(!body||noteSaving)return
 noteSaving=true
 $('del').disabled=true
 noteText.readOnly=$('saveNote').disabled=true
 $('noteMessage').textContent='Saving…'
 try{
  const r=await fetch(endpoint.replace(/pm05_entries$/,'pm05_task_notes'),{
   method:'POST',headers,body:JSON.stringify({workspace,task_id:noteTaskId,body}),signal:AbortSignal.timeout(15000)
  })
  if(!r.ok)throw Error(r.status)
  const [note]=await r.json()
  generation++
  const task=items.find(x=>x.id===noteTaskId)
  if(task)task.task_notes=[note,...(task.task_notes||[]).filter(x=>x.id!==note.id)]
  noteText.value=''
  $('noteMessage').textContent='Saved'
  render()
  $('history').scrollTop=0
  return true
 }catch{
  $('noteMessage').textContent='Could not save. Try again.'
 }finally{
  noteSaving=noteText.readOnly=false
  $('del').disabled=busy
  renderNotes()
  noteText.focus()
 }
}
async function request(method='GET',data,id){
 if(method==='POST'&&!data.is_project&&(!hasProject()||data.project_id!==page))return false
 if(busy)return
 generation++
 busy=true
 $('mode').textContent='Connecting…'
 render()
 try{
  const result=await transfer(method,data,id)
  if(method==='GET'){
   items=result
   const saved=JSON.parse(localStorage.getItem(viewKey)||'{}')
   page=saved.page||0
   if(!hasProject())page=0
   agendaOpen=!!saved.agendaOpen
   docsOpen=!!saved.docsOpen&&hasProject()
   if(docsOpen)closeDocument()
  }
  else{
   if(!result.length)throw Error('Entry changed. Refresh the page.')
   if(method==='PATCH')result[0].task_notes=items.find(x=>x.id===id)?.task_notes||[]
   const removed=new Set(method==='DELETE'?result.map(x=>x.id):[id])
   items=items.filter(x=>!removed.has(x.id))
   if(method!=='DELETE')items.unshift(result[0])
   if($('entry').open&&!docsOpen&&!agendaOpen&&!result[0].is_document)showDestination(result[0])
  }
  selected=method==='GET'||method==='DELETE'||result[0]?.is_project?null:result[0]
  $('mode').textContent='Saved in Supabase'
  return true
 }catch(e){
  $('mode').textContent='Connection error'
  alert('Could not '+(method==='GET'?'load entries':'save changes')+'. '+e.message+' Please retry.')
 }finally{busy=false;render()}
}
const iso=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
const today=()=>iso(new Date())
let month=new Date(),dragged
function showDestination(x){
 page=locationOf(x)
 if(page===1&&x.due)month=new Date(x.due+'T12:00')
}
function daysUntil(date){
 return Math.round((Date.parse(date)-Date.parse(today()))/86400000)
}
function daysLabel(days){
 if(!days)return 'Today'
 return Math.abs(days)+(Math.abs(days)===1?' day':' days')+(days<0?' overdue':' away')
}
let agendaDay
function renderAgenda(list){
 const names=new Map(projects().map(p=>[p.id,p.title]))
 const single=names.has(page)
 const rows=single?entries(page):items.filter(x=>!x.is_document&&!x.is_project)
 rows.sort((a,b)=>(a.due||'z').localeCompare(b.due||'z')||taskOrder(a,b))
 const day=date=>Date.parse(date)/86400000
 const label=n=>new Date(n*86400000).toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'})
 const now=day(today())
 const ranges=rows.map(task=>{
  if(!task.due)return null
  const end=day(task.due)
  const start=task.created?day(iso(new Date(task.created))):end
  return {start:Math.min(start,end),end}
 })
 const dated=ranges.filter(Boolean)
 const first=Math.min(now,...dated.map(r=>r.start))
 const last=Math.max(now,...dated.map(r=>r.end))
 const span=last-first+15
 const pos=n=>(n-first)*100/span+'%'
 const chart=document.createElement('div')
 chart.className='gantt'
 chart.style.setProperty('--days',span)
 chart.style.setProperty('--now',pos(now+0.5))
 chart.innerHTML='<div class="axis"><h3></h3><div></div><strong>Due</strong></div>'
 chart.querySelector('h3').textContent=names.get(page)||'All projects'
 const axis=chart.querySelector('.axis div')
 const monthName=new Intl.DateTimeFormat('en-US',{month:'short',timeZone:'UTC'})
 const weekday=new Intl.DateTimeFormat('en-US',{weekday:'long',timeZone:'UTC'})
 for(let i=0;i<span;i++){
  const tick=document.createElement('span')
  const date=new Date((first+i)*86400000)
  const name=weekday.format(date)
  tick.textContent=[monthName.format(date),date.getUTCDate(),name[0]].join('\n')
  tick.title=name+', '+label(first+i)+', '+date.getUTCFullYear()
  if(first+i===now)tick.className='today'
  axis.append(tick)
 }
 list.append(chart)
 if(!rows.length){
  list.insertAdjacentHTML('beforeend','<div class="noTasks">No tasks yet.</div>')
  return
 }
 rows.forEach((task,i)=>{
  appendEntry(chart,task)
  const row=chart.lastChild
  const name=row.querySelector('span')
  if(!single){
   const project=document.createElement('small')
   project.textContent=names.get(task.project_id)||'Unassigned'
   name.append(project)
  }
  const time=row.querySelector('time')
  const track=document.createElement('div')
  track.className='timeline'
  time.before(track)
  const range=ranges[i]
  if(!range){time.textContent='No due date';return}
  const {start,end}=range
  const bar=document.createElement('i')
  bar.className='bar'
  bar.style.left=pos(start)
  bar.style.width=(end-start+1)*100/span+'%'
  bar.title=new Date(start*86400000).toISOString().slice(0,10)+' – '+task.due+' · '+daysLabel(end-now)
  track.append(bar)
  const grip=document.createElement('i')
  grip.className='resizeEnd'
  grip.title='Drag to change due date'
  bar.append(grip)
  grip.onpointerdown=function startResize(e){
   if(busy||!e.isPrimary||e.button!==0)return
   e.preventDefault()
   row.draggable=false
   grip.onpointerdown=null
   grip.setPointerCapture(e.pointerId)
   const origin=e.clientX+list.scrollLeft
   const unit=track.getBoundingClientRect().width/span
   const bounds=list.getBoundingClientRect()
   let frame,edgeSince=0
   let next=end
   function preview(event){
    cancelAnimationFrame(frame)
    const scroll=event.clientX>bounds.right-32?6:event.clientX<bounds.left+155?-6:0
    if(scroll&&event.type==='pointermove'){
     if(!edgeSince)edgeSince=performance.now()
     if(performance.now()-edgeSince<300)frame=requestAnimationFrame(()=>preview(event))
     else{
      const before=list.scrollLeft
      list.scrollLeft+=scroll
      if(list.scrollLeft!==before)frame=requestAnimationFrame(()=>preview(event))
     }
    }else edgeSince=0
    const delta=Math.round((event.clientX+list.scrollLeft-origin)/unit)
    next=Math.max(start,Math.min(first+span-1,end+delta))
    grip.dataset.date=label(next)
    bar.style.width=(next-start+1)*100/span+'%'
    time.textContent=label(next)+', '+new Date(next*86400000).getUTCFullYear()
   }
   grip.onpointermove=preview
   grip.onlostpointercapture=()=>{
    cancelAnimationFrame(frame)
    delete grip.dataset.date
    grip.onpointerdown=startResize
    grip.onpointermove=grip.onpointerup=grip.onlostpointercapture=null
    row.draggable=true
    bar.style.width=(end-start+1)*100/span+'%'
    time.textContent=label(end)+', '+task.due.slice(0,4)
   }
   grip.onpointerup=event=>{
    preview(event)
    grip.onlostpointercapture()
    if(next!==end)request('PATCH',{due:new Date(next*86400000).toISOString().slice(0,10)},task.id)
   }
  }
  row.classList.toggle('finished',task.done)
  row.classList.toggle('late',end<now&&!task.done)
  time.dateTime=task.due
  time.textContent=label(end)+', '+task.due.slice(0,4)
  if(task===selected)grip.scrollIntoView({block:'nearest',inline:'nearest'})
 })
 list.insertAdjacentHTML('beforeend','<small class="chartKey">Drag the right edge of a bar to change its due date. The vertical line marks today. Red bars are overdue. Gray bars are complete.</small>')
}
setInterval(()=>{if(agendaDay!==today())render()},60000)
function calendar(list,rows){
 const year=month.getFullYear(),m=month.getMonth()
 const start=new Date(year,m,1).getDay()
 const weeks=Math.ceil((start+new Date(year,m+1,0).getDate())/7)
 list.innerHTML='<div class="month"><button aria-label="Previous month">◀</button><strong></strong><button aria-label="Next month">▶</button><button>Today</button></div><div class="grid"></div>'
 list.querySelector('strong').textContent=month.toLocaleDateString('en-US',{month:'long',year:'numeric'})
 list.querySelectorAll('button').forEach((b,i)=>b.onclick=()=>{
  month=i===2?new Date():new Date(year,m+(i?1:-1),1)
  selected=null
  render()
 })
 list.querySelectorAll('.month button').forEach((button,i)=>{
  button.title=i===2?'Jump or drop here for today':'Drop here to move to the same day of this month'
  target(button,x=>{
   const day=x.due?Number(x.due.slice(-2)):new Date().getDate()
   const dest=m+(i?1:-1)
   move(x,1,i===2?today():iso(new Date(year,dest,Math.min(day,new Date(year,dest+1,0).getDate()))))
  })
 })
 const grid=list.querySelector('.grid')
 grid.style.setProperty('--weeks',weeks)
 for(const d of ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'])grid.innerHTML+='<b>'+d+'</b>'
 for(let i=0;i<weeks*7;i++){
  const d=new Date(year,m,i-start+1),key=iso(d)
  const cell=document.createElement('div')
  cell.className='day'+(d.getMonth()===m?'':' out')+(key===today()?' current':'')
  cell.dataset.date=key
  cell.innerHTML='<button aria-label="Add entry on '+key+'">'+d.getDate()+'</button>'
  cell.onclick=e=>{if(!e.target.closest('.row'))openEntry(null,key)}
  target(cell,x=>move(x,1,key))
  for(const x of rows.filter(x=>x.due===key))appendEntry(cell,x)
  grid.append(cell)
 }
 for(const [label,bucket,group] of [['Undated',1,rows.filter(x=>!x.due)],['Unassigned',0,entries(0).sort(taskOrder)]]){
  if(!group.length&&bucket)continue
  const tray=document.createElement('div')
  tray.style.cssText='max-height:104px;overflow:auto;flex:none;padding:6px;background:#eee;font-size:13px'
  tray.textContent=label+(bucket?'':' · Drag entries onto a day')
  target(tray,x=>move(x,bucket,bucket?null:x.due))
  for(const x of group)appendEntry(tray,x)
  list.append(tray)
 }
}
function clearDrag(){
 dragged=null
 document.querySelectorAll('.over').forEach(el=>el.classList.remove('over'))
}
function target(el,action,accepts=()=>true){
 el.ondragover=e=>{
  if(!dragged||busy)return
  e.stopPropagation()
  if(!accepts(dragged)){
   e.dataTransfer.dropEffect='none'
   return
  }
  e.preventDefault()
  document.querySelector('.over')?.classList.remove('over')
  el.classList.add('over')
 }
 el.ondragleave=()=>el.classList.remove('over')
 el.ondrop=e=>{
  if(!dragged||busy)return
  e.preventDefault()
  e.stopPropagation()
  const source=dragged
  clearDrag()
  if(accepts(source))action(source,e)
 }
}
const position=x=>x.sort_position??-Date.parse(x.created)/1000
function taskOrder(a,b){
 return (a.due||'z').localeCompare(b.due||'z')||position(a)-position(b)||a.id.localeCompare(b.id)
}
function destination(where){
 return {bucket:where===1?1:0,project_id:typeof where==='string'?where:null}
}
async function move(x,where,due,anchor,after){
 if(anchor===x||anchor&&anchor.due!==x.due)return
 const group=entries(where).filter(y=>y!==x&&y.due===due).sort(taskOrder)
 const index=anchor?group.indexOf(anchor)+Number(after):group.length
 const left=group[index-1],right=group[index]
 const sort_position=left&&right?(position(left)+position(right))/2:left?position(left)+1024:right?position(right)-1024:0
 if(await request('PATCH',{...destination(where),due,sort_position},x.id)){
  if(!docsOpen)showDestination({...destination(where),due})
  render()
 }
}
// Store text operations, never executable HTML. Legacy notes are plain text.
const richPrefix='pm05:rich:v1:'
const formats=['header','bold','italic','underline','strike','list','align','blockquote','link']
function readDocument(value){
 if(value.startsWith(richPrefix)){
  try{
   const ops=JSON.parse(value.slice(richPrefix.length))
   if(Array.isArray(ops)&&ops.every(op=>typeof op.insert==='string')){
    return ops.map(op=>({
     insert:op.insert,
     attributes:Object.fromEntries(Object.entries(op.attributes||{}).filter(([k,v])=>
      k==='link'?validWebLink(v):formats.includes(k)&&[true,1,2,3,'ordered','bullet','center','right','justify'].includes(v)))
    }))
   }
  }catch{}
 }
 return [{insert:value}]
}
function validWebLink(value){
 if(typeof value!=='string'||!/^https?:\/\//i.test(value))return false
 try{return !!new URL(value).hostname}catch{return false}
}
function linkAddresses(){
 const text=editor.getText()
 for(const match of text.matchAll(/\b(?:https?:\/\/|www\.)[^\s<>"']+/gi)){
  const label=match[0].replace(/[.,!?;:]+$/,'').replace(/\)$/,(end)=>match[0].includes('(')?end:'')
  const url=/^www\./i.test(label)?'https://'+label:label
  if(validWebLink(url)&&!editor.getFormat(match.index,label.length).link){
   editor.formatText(match.index,label.length,'link',url,'api')
  }
 }
}
let linkRange
function editLink(){
 const range=editor.getSelection(true)||{index:editor.getLength()-1,length:0}
 const format=editor.getFormat(range)
 const address=typeof format.link==='string'?format.link:''
 let {index,length}=range
 if(address){
  while(index>0&&editor.getFormat(index-1,1).link===address){index--;length++}
  while(index+length<editor.getLength()-1&&editor.getFormat(index+length,1).link===address)length++
 }
 linkRange={index,length}
 const text=editor.getText(index,length).trim()
 $('linkName').value=text
 $('linkAddress').value=address||(validWebLink(text)||/^www\./i.test(text)?text:'')
 $('linkAddress').setCustomValidity('')
 $('unlink').hidden=!address
 $('linkDialog').showModal()
 $('linkName').select()
}
$('cancelLink').onclick=()=>$('linkDialog').close()
$('unlink').onclick=()=>{
 $('linkDialog').close()
 editor.formatText(linkRange.index,linkRange.length,'link',false,'user')
}
$('linkAddress').oninput=e=>e.target.setCustomValidity('')
$('linkForm').onsubmit=e=>{
 e.preventDefault()
 const field=$('linkAddress')
 let url=field.value.trim()
 if(!/^[a-z][\w+.-]*:/i.test(url))url='https://'+url
 if(!validWebLink(url)){
  field.setCustomValidity('Enter a valid web address starting with https:// or http://.')
  field.reportValidity()
  return
 }
 const {index,length}=linkRange
 const label=$('linkName').value.trim()||url
 $('linkDialog').close()
 if(editor.getText(index,length)===label)editor.formatText(index,length,'link',url,'user')
 else{
  const Delta=Quill.import('delta')
  const attrs={link:url}
  for(const k of ['bold','italic','underline','strike'])if(editor.getFormat(index,length)[k]===true)attrs[k]=true
  editor.updateContents(new Delta().retain(index).delete(length).insert(label,attrs),'user')
 }
 editor.setSelection(index+label.length,0,'silent')
 editor.format('link',false,'silent')
}
let editor,sheet
// Keep the grid in a zero-length operation so legacy readers still see the rich text.
function documentOps(){
 const ops=editor.getContents().ops
 if(sheet)ops.push({insert:'',sheet})
 return ops
}
function loadSheet(value){
 sheet=null
 if(value.startsWith(richPrefix)){
  try{
   const data=JSON.parse(value.slice(richPrefix.length)).find(op=>op.sheet)?.sheet
   if(data&&Number.isInteger(data.rows)&&data.rows>0&&data.rows<=200&&
      Number.isInteger(data.cols)&&data.cols>0&&data.cols<=26&&data.cells)sheet=data
  }catch{}
 }
 drawSheet()
}
function cellValue(key,path=new Set(),memo=new Map()){
 if(memo.has(key))return memo.get(key)
 if(path.has(key)||path.size>50)return '#CYCLE!'
 const raw=String(sheet.cells[key]??'')
 if(!raw.startsWith('='))return raw
 const formula=raw.toUpperCase().replaceAll(' ','')
 const sum=/^=SUM\(([A-Z])(\d+):([A-Z])(\d+)\)$/.exec(formula)
 const calc=/^=([A-Z]\d+|-?\d+(?:\.\d+)?)([+*/-])([A-Z]\d+|-?\d+(?:\.\d+)?)$/.exec(formula)
 path.add(key)
 const number=term=>Number(/^[A-Z]/.test(term)?cellValue(term,new Set(path),memo):term)
 let value=NaN
 if(sum&&+sum[2]>=1&&+sum[4]<=sheet.rows&&+sum[2]<=+sum[4]&&sum[1]<=sum[3]){
  value=0
  for(let c=sum[1].charCodeAt(0);c<=sum[3].charCodeAt(0);c++)
   for(let r=+sum[2];r<=+sum[4];r++)value+=number(String.fromCharCode(c)+r)
 }else if(calc){
  const x=number(calc[1]),y=number(calc[3])
  value={'+':x+y,'-':x-y,'*':x*y,'/':x/y}[calc[2]]
 }
 const result=Number.isFinite(value)?String(+value.toPrecision(12)):'#ERROR!'
 memo.set(key,result)
 return result
}
function drawSheet(){
 const panel=$('sheet')
 panel.replaceChildren()
 panel.hidden=!sheet
 if(!sheet)return
 const tools=document.createElement('div')
 for(const [key,label,max] of [['rows','+ Row',200],['cols','+ Column',26]]){
  const button=document.createElement('button')
  button.textContent=label
  button.disabled=sheet[key]>=max
  button.onclick=()=>{sheet[key]++;drawSheet();documentChanged()}
  tools.append(button)
 }
 const remove=document.createElement('button')
 remove.textContent='Remove sheet'
 remove.onclick=()=>{
  if(!confirm('Remove the spreadsheet and its data from this document?'))return
  sheet=null
  drawSheet()
  $('sheetButton').setAttribute('aria-pressed','false')
  documentChanged()
 }
 tools.append(remove)
 const hint=document.createElement('small')
 hint.textContent='Try =SUM(A1:A5) or =A1*B1'
 tools.append(hint)
 const table=document.createElement('table')
 const inputs=new Map()
 function refresh(){
  const memo=new Map()
  for(const [key,input] of inputs)if(input!==document.activeElement)input.value=cellValue(key,new Set(),memo)
 }
 for(let r=0;r<=sheet.rows;r++){
  const row=table.insertRow()
  for(let c=0;c<=sheet.cols;c++){
   const cell=row.insertCell()
   const col=String.fromCharCode(64+c)
   if(!r||!c){cell.textContent=r|| (c?col:'');continue}
   const key=col+r
   const input=document.createElement('input')
   inputs.set(key,input)
   input.setAttribute('aria-label',key)
   input.onfocus=()=>{input.value=sheet.cells[key]||'';input.select()}
   input.oninput=()=>{
    sheet.cells[key]=input.value
    refresh()
    documentChanged()
   }
   input.onblur=()=>{input.value=cellValue(key)}
   input.onkeydown=e=>{
    if(e.key==='Enter'){
     e.preventDefault()
     const next=inputs.get(col+(r+1))
     if(next)next.focus()
     else input.blur()
    }
   }
   cell.append(input)
  }
 }
 refresh()
 panel.append(tools,table)
}
function loadDocument(value){
 if(!editor){
  editor=new Quill('#editor',{
   theme:'snow',formats,
   modules:{toolbar:{handlers:{link:editLink},container:[[{header:[1,2,3,false]}],['bold','italic','underline','strike'],
    [{list:'ordered'},{list:'bullet'},'blockquote'],[{align:[]}],['link'],['clean']]}}
  })
  const sheetButton=document.createElement('button')
  sheetButton.type='button'
  sheetButton.id='sheetButton'
  sheetButton.textContent='Spreadsheet'
  sheetButton.title='Add or show spreadsheet'
  sheetButton.onclick=()=>{
   if(!sheet){
    sheet={rows:6,cols:5,cells:{}}
    drawSheet()
    documentChanged()
   }else $('sheet').hidden=!$('sheet').hidden
   sheetButton.setAttribute('aria-pressed',!$('sheet').hidden)
  }
  editor.getModule('toolbar').container.append(sheetButton)
  const linkButton=$('rich').querySelector('.ql-link')
  linkButton.title='Insert or edit link'
  linkButton.setAttribute('aria-label',linkButton.title)
  editor.root.addEventListener('click',e=>{
   const a=e.target.closest('a')
   if(!a)return
   e.preventDefault()
   if(validWebLink(a.getAttribute('href')))window.open(a.href,'_blank','noopener,noreferrer')
  })
  editor.root.setAttribute('aria-label','Document body')
  editor.root.setAttribute('role','textbox')
  editor.root.setAttribute('aria-multiline','true')
  editor.on('text-change',(_delta,_old,source)=>{if(source==='user')documentChanged()})
 }
 $('sheetButton').setAttribute('aria-pressed',!!sheet)
 editor.setContents(readDocument(value),'silent')
 linkAddresses()
 editor.history.clear()
}
const form=document.querySelector('#entry form')
let timer,dirty,saving,closing,draftId
function openEntry(x,date=today()){
 if(busy||(!x&&!hasProject()))return
 editing=x
 draftId=x?.id||crypto.randomUUID()
 dirty=closing=false
 $('caption').textContent=x?'Edit entry':'Add entry'
 $('del').hidden=!x
 $('title').value=taskTitle(x?.title||'')
 $('notes').value=x?.notes||''
 $('originalNote').hidden=!x?.notes?.trim()
 noteTaskId=draftId
 noteText.value=''
 $('noteMessage').textContent=''
 renderNotes()
 $('bucket').replaceChildren(new Option('Unassigned','0'))
 for(const p of projects())$('bucket').add(new Option(p.title,p.id))
 $('bucket').disabled=!x
 $('bucket').value=x?locationOf(x):page
 $('due').value=x?x.due||'':date
 $('editNoDue').checked=!$('due').value
 let lastDate=$('due').value||today()
 $('due').oninput=()=>{
  if($('due').value)lastDate=$('due').value
  $('editNoDue').checked=!$('due').value
 }
 $('editNoDue').oninput=()=>{
  $('due').value=$('editNoDue').checked?'':lastDate
 }
 $('status').textContent='Changes save automatically'
 $('entry').showModal()
}
$('add').onclick=()=>openEntry()
$('del').onclick=async()=>{
 if(!editing||busy||saving||noteSaving)return
 if(!confirm('Delete “'+taskTitle(editing.title)+'” and all its notes? This cannot be undone.'))return
 clearTimeout(timer)
 form.inert=true
 try{
  if(await request('DELETE',undefined,editing.id)){
   dirty=false
   noteText.value=''
   $('entry').close()
  }
 }finally{form.inert=false}
}
form.oninput=e=>{
 if(e.target===noteText){$('noteMessage').textContent='';return}
 dirty=true
 $('status').textContent='Editing…'
 clearTimeout(timer)
 timer=setTimeout(flush,400)
}
form.onchange=e=>{if(e.target!==noteText)flush()}
async function flush(){
 clearTimeout(timer)
 if(saving)return
 if(dirty){
  const title=$('title').value.trim()
  if(!title){
   $('status').textContent='Enter a title to save'
   if(closing)$('title').focus()
   closing=false
   return
  }
  dirty=false
  saving=true
  $('status').textContent='Saving…'
  const data={title:taskTitle(title),notes:$('notes').value,...destination($('bucket').value==='0'?0:$('bucket').value),due:$('due').value||null}
  const changed=Object.fromEntries(Object.entries(data).filter(([key,value])=>value!==editing?.[key]))
  const ok=editing?await request('PATCH',changed,draftId):await request('POST',{...data,workspace,id:draftId})
  saving=false
  if(!ok){
   dirty=true
   closing=false
   $('status').textContent='Not saved. Click Done to retry.'
   return
  }
  editing=selected
  $('del').hidden=false
  $('bucket').disabled=false
  renderNotes()
  $('status').textContent='Saved'
  if(dirty)return flush()
 }
 if(closing){
  if(noteSaving)return
  if(noteText.value.trim()&&(!editing||!await saveNote())){
   closing=false
   if(!editing)$('title').focus()
   return
  }
  noteText.value=''
  $('entry').close()
 }
}
function finish(e){
 e.preventDefault()
 if(noteSaving||form.inert)return
 if(!editing&&!saving&&!$('title').value.trim()&&!$('notes').value.trim())dirty=false
 closing=true
 flush()
}
form.noValidate=true
form.onsubmit=finish
$('entry').oncancel=finish
$('entry').onclick=e=>{if(e.target===$('entry'))finish(e)}
window.onbeforeunload=e=>{if(noteSaving||noteText.value.trim()||docDirty||dirty||saving||busy){e.preventDefault();e.returnValue=true}}

async function transfer(method,data,id){
  let result=[],offset=0
  do{
   const deletingProject=method==='DELETE'&&items.some(x=>x.id===id&&x.is_project)
   const url=endpoint+(deletingProject?'?or=(id.eq.'+encodeURIComponent(id)+',project_id.eq.'+encodeURIComponent(id)+')':id?'?id=eq.'+id:method==='GET'?'?select=*,task_notes:pm05_task_notes(id,body,created)&task_notes.order=created.desc,id&order=created.desc,id&limit=500&offset='+offset:'')
   const r=await fetch(url,{cache:"no-store",method,headers,body:JSON.stringify(data),signal:AbortSignal.timeout(15000)})
   if(!r.ok)throw Error(r.status)
   const batch=await r.json()
   result.push(...batch)
   if(method!=='GET'||batch.length<500)break
   offset+=500
  }while(true)
  return result
}
let generation=0,polling=false,recognition=null
const blocked=()=>$('linkDialog').open||docDirty||docWrite||busy||dragged||document.hidden||$('entry').open
async function sync(){
 if(blocked()||polling)return
 polling=true
 const version=generation
 try{
  const latest=await transfer('GET')
  if(version!==generation||blocked())return
  const current=new Map(items.map(x=>[x.id,JSON.stringify(x)]))
  if(latest.length!==items.length||latest.some(x=>current.get(x.id)!==JSON.stringify(x))){
   items=latest
   if(docsOpen&&!hasProject()){docsOpen=false;page=0;rememberView()}
   if(docsOpen&&activeDoc){
    const updated=documents().find(x=>x.id===activeDoc.id)
    if(!updated)closeDocument()
    else if(updated&&(updated.notes!==activeDoc.notes||updated.title!==activeDoc.title))showDocument(updated)
   }
   selected=items.find(x=>x.id===selected?.id)
   const scroll=$('list').scrollTop
   render()
   $('list').scrollTop=scroll
  }
  $('mode').textContent='Synced'
 }catch{
  if(version===generation)$('mode').textContent='Offline · retrying'
 }finally{polling=false}
}
setInterval(sync,3000)
document.addEventListener('visibilitychange',sync)
window.addEventListener('online',sync)
window.addEventListener('focus',sync)
$('entry').addEventListener('close',sync)

const capture=$('capture'),hint=$('hint')
function parseEntry(value){
 const text=value.trim()
 if(manualDate===null)return {title:text,due:null}
 const match=text.match(/^(.+?)\s+(?:(?:on|by|due)\s+)?(today|tomorrow|sunday|monday|tuesday|wednesday|thursday|friday|saturday)[.!?]?$/i)
 if(!match)return {title:text,due:today()}
 const date=new Date()
 const day=match[2].toLowerCase()
 const index=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'].indexOf(day)
 const offset=day==='today'?0:day==='tomorrow'?1:(index-date.getDay()+7)%7||7
 date.setDate(date.getDate()+offset)
 return {title:match[1].trim(),due:iso(date)}
}
const quickDate=$('quickDate')
let manualDate=''
function resetDate(){
 manualDate=''
 $('noDue').setAttribute('aria-pressed','false')
 quickDate.value=today()
 $('dateText').textContent='Due date'
}
resetDate()
$('noDue').onclick=()=>{
 if(manualDate===null)resetDate()
 else{quickDate.value='';quickDate.onchange()}
 preview()
}
quickDate.onpointerdown=()=>{if(manualDate==='')quickDate.value=today()}
quickDate.onclick=e=>{
 if(quickDate.showPicker){
  try{quickDate.showPicker();e.preventDefault()}catch{}
 }
}
quickDate.onchange=()=>{
 manualDate=quickDate.value||null
 $('noDue').setAttribute('aria-pressed',manualDate===null)
 if(manualDate)$('dateText').textContent=new Date(manualDate+'T12:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})
 else $('dateText').textContent='Due date'
 preview()
}
function preview(){
 const {title,due}=parseEntry(capture.value)
 hint.textContent=title?(due?'Due '+(manualDate||due):'No due date')+' · Press Enter to add':''
}
capture.oninput=preview
$('quick').onsubmit=async e=>{
 e.preventDefault()
 if(busy||recognition||!hasProject()||docsOpen)return
 const raw=capture.value
 const {title,due:parsedDue}=parseEntry(raw)
 const due=manualDate===''?parsedDue:manualDate
 if(!title)return capture.focus()
 if(title.length>200){hint.textContent='Shorten the entry to 200 characters.';return}
 const ok=await request('POST',{title:taskTitle(title),due,workspace,id:crypto.randomUUID(),...destination(page)})
 if(ok&&capture.value===raw){
  resetDate()
  capture.value=''
  hint.textContent=''
  if(agendaOpen)$('quick').scrollIntoView({block:'nearest',inline:'nearest'})
  else $('list').scrollTop=0

 }
}

let silenceTimer=null
function cancelAudio(){
 clearTimeout(silenceTimer)
 silenceTimer=null
 const active=recognition
 recognition=null
 if(active){
  active.abort()
  capture.classList.remove('listening')
  preview()
 }
 capture.readOnly=false
}
capture.onpointerdown=e=>{
 if(agendaOpen)return
 if(e.pointerType==='touch'&&(window.SpeechRecognition||window.webkitSpeechRecognition))capture.readOnly=true
}
capture.onclick=()=>{
 if(agendaOpen)return
 if(recognition){
  cancelAudio()
  capture.focus()
  return
 }
 startAudio()
}
capture.onkeydown=e=>{
 if(e.key==='Escape')cancelAudio()
}
document.addEventListener('pointerdown',e=>{
 if(!e.target.closest('#quick')&&recognition)cancelAudio()
})
function startAudio(){
 const Speech=window.SpeechRecognition||window.webkitSpeechRecognition
 if(!Speech){
  capture.readOnly=false;hint.textContent='Voice input unavailable. Type here instead.'
  capture.focus()
  return
 }
 const prefix=capture.value.trim()
 const speech=new Speech()
 speech.lang='en-US'
 speech.continuous=true
 speech.interimResults=true
 recognition=speech
 capture.classList.add('listening')
 capture.readOnly=true
 hint.textContent='Listening… Try “Call Sam tomorrow”. Tap again to stop.'

 let ended=false
 function release(){
  clearTimeout(silenceTimer)
  silenceTimer=null
  recognition=null
  capture.readOnly=false
  capture.classList.remove('listening')
 }
 function schedule(){
  clearTimeout(silenceTimer)
  silenceTimer=null
  if(recognition!==speech||!capture.value.trim())return
  hint.textContent='Adds after 3 seconds of silence. Tap to stop.'
  silenceTimer=setTimeout(()=>{
   if(recognition!==speech)return
   release()
   if(!ended)speech.abort()
   if(capture.value.trim()&&hasProject()&&!docsOpen)$('quick').requestSubmit()
  },3000)
 }
 speech.onspeechstart=()=>{
  if(recognition!==speech)return
  clearTimeout(silenceTimer)
  silenceTimer=null
 }
 speech.onspeechend=()=>{if(recognition===speech)schedule()}
 speech.onresult=e=>{
  if(recognition!==speech)return
  capture.value=[prefix,...Array.from(e.results,r=>r[0].transcript.trim())].filter(Boolean).join(' ')
  schedule()
 }
 speech.onerror=e=>{
  if(recognition!==speech)return
  if(e.error==='no-speech'&&capture.value.trim())return
  release()
  hint.textContent=e.error==='not-allowed'?'Allow microphone access to dictate.':'Tap to try again.'
 }
 speech.onend=()=>{
  if(recognition!==speech)return
  ended=true
  if(!capture.value.trim()){
   release()
   hint.textContent='No speech detected. Tap to try again.'
  }else if(!silenceTimer)schedule()
 }
 try{speech.start()}catch{release();hint.textContent='Voice input unavailable.'}
}
const dayNote=$('dayNote')
let noteAnchor,hideTimer,eventRequest
function hideDayNote(){
 clearTimeout(hideTimer)
 eventRequest?.abort()
 noteAnchor?.removeAttribute('aria-describedby')
 noteAnchor=null
 dayNote.hidden=true
}
function delayHide(){
 clearTimeout(hideTimer)
 hideTimer=setTimeout(hideDayNote,180)
}
function positionDayNote(){
 const box=noteAnchor.getBoundingClientRect()
 const left=Math.max(8,Math.min(box.left,innerWidth-dayNote.offsetWidth-8))
 const top=box.bottom+dayNote.offsetHeight+12<=innerHeight?box.bottom+4:box.top-dayNote.offsetHeight-4
 dayNote.style.left=left+'px'
 dayNote.style.top=Math.max(8,top)+'px'
}
async function showDayNote(anchor,date){
 clearTimeout(hideTimer)
 if(noteAnchor===anchor)return
 hideDayNote()
 noteAnchor=anchor
 anchor.setAttribute('aria-describedby','dayNote')
 dayNote.hidden=false
 dayNote.textContent='Checking DayFlow…'
 positionDayNote()
 const controller=new AbortController()
 eventRequest=controller
 const timeout=setTimeout(()=>controller.abort(),15000)
 try{
  const response=await fetch(endpoint.replace('/pm05_entries','/rpc/pm05_events_on_day'),{
   method:'POST',headers:{apikey:headers.apikey,'x-pm05':workspace,'Content-Type':'application/json'},
   body:JSON.stringify({due_day:date}),signal:controller.signal
  })
  if(!response.ok)throw Error(response.status)
  const events=await response.json()
  if(noteAnchor!==anchor||controller!==eventRequest)return
  const heading=document.createElement('strong')
  heading.textContent=new Date(date+'T12:00').toLocaleDateString('en-US',{weekday:'long',month:'short',day:'numeric'})
  dayNote.replaceChildren(heading)
  for(const event of events){
   if(event.date!==date)continue
   const line=document.createElement('div')
   const time=document.createElement('b')
   time.textContent=event.start_time?new Date(date+'T'+event.start_time).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'}):'All day'
   line.append(time,document.createTextNode(event.title))
   dayNote.append(line)
  }
  if(!heading.nextElementSibling)dayNote.append('No DayFlow events on this date.')
  dayNote.scrollTop=0
  positionDayNote()
 }catch{
  if(noteAnchor===anchor&&controller===eventRequest)dayNote.textContent='Could not load DayFlow events.'
 }finally{clearTimeout(timeout)}
}
function bindDate(anchor,date){
 anchor.tabIndex=0
 anchor.onpointerenter=e=>{if(e.pointerType!=='touch')showDayNote(anchor,date)}
 anchor.onpointerleave=e=>{if(e.pointerType!=='touch'&&anchor===noteAnchor)delayHide()}
 anchor.onfocus=()=>{if(anchor.matches(':focus-visible'))showDayNote(anchor,date)}
 anchor.onblur=()=>{if(noteAnchor===anchor)delayHide()}
 anchor.onclick=e=>{e.stopPropagation();showDayNote(anchor,date)}
 anchor.ondblclick=e=>e.stopPropagation()
 anchor.onkeydown=e=>{
  if(e.key==='Enter'||e.key===' '){
   e.stopPropagation()
   e.preventDefault()
   showDayNote(anchor,date)
  }
 }
}
dayNote.onpointerenter=()=>clearTimeout(hideTimer)
dayNote.onpointerleave=e=>{if(e.pointerType!=='touch')delayHide()}
document.addEventListener('pointerdown',e=>{
 if(noteAnchor&&!dayNote.contains(e.target)&&!noteAnchor.contains(e.target))hideDayNote()
})
document.addEventListener('keydown',e=>{if(e.key==='Escape')hideDayNote()})
$('list').addEventListener('scroll',hideDayNote)
window.addEventListener('resize',hideDayNote)
request()
