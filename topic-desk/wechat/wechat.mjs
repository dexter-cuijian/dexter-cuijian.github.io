const key='topic-desk:wechat:v1';
const pendingKey='topic-desk:wechat:import';
const fields=['topic','profile','sources','gaps','title','summary','body','images'];
const flags=['research','verified','rights'];
const el=id=>document.getElementById(id);
const tell=value=>{el('status').textContent=value;};

function getValues(){
  return Object.fromEntries([...fields.map(id=>[id,el(id).value.trim()]),...flags.map(id=>[id,el(id).checked])]);
}
function save(){
  try{localStorage.setItem(key,JSON.stringify(getValues()));}
  catch{tell('浏览器存储不可用，请先复制当前稿件。');}
}
function sourceRows(value){
  return value.split('\n').filter(line=>line.trim()).map(line=>{
    const [name,address,...rest]=line.split('|').map(part=>part.trim());
    let url;
    try{url=new URL(address);}catch{throw new Error('来源台账请按「名称 | 链接 | 要点」填写。');}
    if(!name||url.protocol!=='https:'||url.username||url.password||!rest.join('|').trim()) throw new Error('每条来源需要名称、HTTPS 链接和对应事实。');
    return {name,url:url.href,facts:rest.join(' | ')};
  });
}
const ledger=rows=>rows.map((row,index)=>`[${index+1}] ${row.name}\n${row.url}\n${row.facts}`).join('\n\n');
const today=()=>new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Asia/Shanghai'}).format(new Date());
try{
  const saved=JSON.parse(localStorage.getItem(key)||'{}');
  for(const id of fields) el(id).value=typeof saved[id]==='string'?saved[id]:'';
  for(const id of flags) el(id).checked=Boolean(saved[id]);
  const incoming=JSON.parse(sessionStorage.getItem(pendingKey)||'null');
  if(incoming){
    el('topic').value ||= incoming.topic;
    const entry=incoming.source+' | '+incoming.url+' | '+incoming.notes;
    if(!el('sources').value.includes(incoming.url)) el('sources').value=[el('sources').value,entry].filter(Boolean).join('\n');
    el('verified').checked=false;
    el('rights').checked=false;
    sessionStorage.removeItem(pendingKey);
    save();
    tell('已带入选题和来源，请核对原文再使用。');
  }
}catch{tell('未能读取浏览器中的写作记录。');}
for(const id of [...fields,...flags]) el(id).addEventListener('input',()=>{
  if(!flags.includes(id)){el('verified').checked=false;el('rights').checked=false;}
  save();
});
el('copy-prompt').addEventListener('click',async()=>{
  try{
    const v=getValues();
    if(!v.topic)throw new Error('先填写今日主题。');
    const rows=sourceRows(v.sources);
    const task=[
      '# 公众号写作任务',`日期：${today()}`,`主题：${v.topic}`,`读者与要求：${v.profile||'自然、具体，以事实为准'}`,
      v.research?'允许联网查证公开来源。可用时优先官方文件、原始报道和公开数据。':'只使用下方素材，信息不足时先列出需要补充的材料。',
      '依次完成素材摘要、来源台账、提纲、初稿、质检、终稿和发布包。提纲包含三种切入角度，并说明推荐角度的理由和风险。正文标来源编号，质检按段列问题，只定点修改需要改的段落。',
      '不编造数据、案例、引语或个人经历。区分事实与观点。来源冲突并列，关键事实无法核实时先停下来问我。发布包包括标题与摘要、正文与来源、配图清单及发布检查单。只交付发布包，由我人工审核发布。',
      rows.length?'## 已有来源\n'+ledger(rows):'',v.gaps?'## 待核实或冲突\n'+v.gaps:'',v.body?'## 已有草稿\n'+v.body:''
    ].filter(Boolean).join('\n\n');
    await navigator.clipboard.writeText(task);
    tell('已复制工作指令，可贴到 Codex 继续写作。');
  }catch(error){tell(error.message);}
});

el('export').addEventListener('click',()=>{
  try{
    const v=getValues();
    const rows=sourceRows(v.sources);
    if(!v.topic||!v.title||!v.body||!rows.length) throw new Error('导出前请补齐主题、标题、正文和来源台账。');
    if(v.gaps||rows.some(row=>row.facts.startsWith('需核实'))||!v.verified||!v.rights) throw new Error('请先处理事实缺口并完成两项人工检查。');
    const output=[`# ${v.title}`,v.summary,`## 正文\n${v.body}`,'## 来源台账\n'+ledger(rows),
      '## 配图与版权\n'+(v.images||'本稿未记录配图。'),'## 发布检查\n- [x] 核对事实与来源\n- [x] 检查标题、图片版权与隐私\n- [ ] 人工审核后手动发布'].filter(Boolean).join('\n\n');
    const url=URL.createObjectURL(new Blob([output+'\n'],{type:'text/markdown; charset=utf-8'}));
    const anchor=document.createElement('a');
    anchor.href=url;anchor.download=today()+'-公众号发布包.md';anchor.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    tell('发布包已导出，请人工审核后手动发布。');
  }catch(error){tell(error.message);}
});
