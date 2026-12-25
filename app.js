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
const tabs=[...document.querySelectorAll('aside button')]
$('today').textContent=new Date().toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',year:'numeric'})
$('account').hidden=false
$('account').style.display='flex'
$('account').textContent='Private link'
$('account').onclick=()=>prompt('Save this link to open your workspace on another device. Anyone with it can view and edit your entries.',location.href.split('#')[0]+'#'+workspace)
function render(){
 tabs.forEach((t,i)=>{
  t.classList.toggle('active',page===i)
  t.setAttribute('aria-selected',page===i)
  t.querySelector('span').textContent=items.filter(x=>x.bucket===i).length
  t.onclick=()=>{page=i;selected=null;render()}
 })
 $('heading').textContent=page?'Calendar':'Inbox'
 $('edit').disabled=$('del').disabled=!selected||busy
 $('add').disabled=busy
 const rows=items.filter(x=>x.bucket===page)
 if(page)rows.sort((a,b)=>(a.due||'z').localeCompare(b.due||'z'))
 $('count').textContent=rows.length+' '+(rows.length===1?'entry':'entries')+'  •  '+rows.filter(x=>x.done).length+' completed'
 const list=$('list')
 list.replaceChildren()
 if(!rows.length)list.innerHTML='<div class="empty">'+icon(page?'calendar':'inbox')+'<strong>'+(page?'Nothing scheduled':'Your inbox is empty')+'</strong>Click Add entry to get started.</div>'
 for(const x of rows){
  const row=document.createElement('div')
  row.className='row'+(selected===x?' selected':'')
  row.tabIndex=0
  row.innerHTML='<input type="checkbox" aria-label="Completed"><span></span><time></time>'
  const [check,name,date]=row.children
  name.textContent=x.title
  name.classList.toggle('done',x.done)
  row.title=x.notes
  date.textContent=x.due?new Date(x.due+'T12:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}):'—'
  check.checked=x.done
  check.disabled=busy
  check.onclick=e=>e.stopPropagation()
  check.onchange=()=>request('PATCH',{done:check.checked},x.id)
  row.onclick=()=>{
   selected=x
   list.querySelector('.selected')?.classList.remove('selected')
   row.classList.add('selected')
   $('edit').disabled=$('del').disabled=busy
  }
  row.ondblclick=()=>openEntry(x)
  row.onkeydown=e=>{if(e.key==='Enter')openEntry(x)}
  list.append(row)
 }
}
async function request(method='GET',data,id){
 if(busy)return
 busy=true
 $('mode').textContent='Connecting…'
 render()
 try{
  let result=[],offset=0
  do{
   const url=endpoint+(id?'?id=eq.'+id:method==='GET'?'?order=created.desc,id&limit=500&offset='+offset:'')
   const r=await fetch(url,{method,headers,body:JSON.stringify(data),signal:AbortSignal.timeout(15000)})
   if(!r.ok)throw Error(r.status)
   const batch=await r.json()
   result.push(...batch)
   if(method!=='GET'||batch.length<500)break
   offset+=500
  }while(true)
  if(method==='GET')items=result
  else{
   if(!result.length)throw Error('Entry changed. Refresh the page.')
   items=items.filter(x=>x.id!==id)
   if(method!=='DELETE')items.unshift(result[0])
   if($('entry').open){page=result[0].bucket;$('entry').close()}
  }
  selected=method==='GET'||method==='DELETE'?null:result[0]
  $('mode').textContent='Saved in Supabase'
 }catch(e){
  $('mode').textContent='Connection error'
  alert('Could not '+(method==='GET'?'load entries':'save changes')+'. '+e.message+' Please retry.')
 }finally{busy=false;render()}
}
function openEntry(x){
 if(busy)return
 editing=x
 $('caption').textContent=x?'Edit entry':'Add entry'
 $('title').value=x?.title||''
 $('notes').value=x?.notes||''
 $('bucket').selectedIndex=x?.bucket??page
 $('due').value=x?.due||''
 $('entry').showModal()
}
$('add').onclick=()=>openEntry()
$('edit').onclick=()=>openEntry(selected)
$('del').onclick=()=>{if(confirm('Delete “'+selected.title+'”?'))request('DELETE',undefined,selected.id)}
document.querySelector('form').onsubmit=e=>{
 e.preventDefault()
 const title=$('title').value.trim()
 if(!title)return $('title').focus()
 const data={title,notes:$('notes').value,bucket:$('bucket').selectedIndex,due:$('due').value||null}
 if(editing)request('PATCH',data,editing.id)
 else request('POST',{...data,workspace,id:crypto.randomUUID()})
}
request()
