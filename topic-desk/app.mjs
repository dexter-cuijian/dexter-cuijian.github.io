import {publicationCopy, topicPreview} from './copy.mjs';

import {onlineRequest} from './online.mjs';

const q = id => document.getElementById(id);
const categoryNames = {sports:'体育新闻',social:'球星动态',trailers:'流媒体预告'};
const views = {inbox:'待筛选',shortlist:'已入选',archived:'已跳过',...categoryNames};
const requests = {state:{items:[],accounts:[],reports:[]}, view:'inbox',active:null,dirty:new Map()};
const format = new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Shanghai'});
const day = new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric',timeZone:'Asia/Shanghai'});
let toastTimer;

function node(tag,className,text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
}
function date(value, formatter=day) {
  return value && Number.isFinite(Date.parse(value)) ? formatter.format(new Date(value)) : '';
}
function notice(text) {
  q('toast').textContent = text;
  q('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {q('toast').hidden=true;},5000);
}
const api = onlineRequest;

function button(label,style,click) {
  const control = node('button','button '+style,label);
  control.type = 'button';
  control.addEventListener('click',click);
  return control;
}
function link(label,url,className) {
  const control = node('a',className,label);
  control.href = url;
  control.target = '_blank';
  control.rel = 'noopener noreferrer';
  return control;
}
function visible(item,view) {
  return view in categoryNames ? item.category === view && item.status !== 'archived' : item.status === view;
}
function filtered() {
  const query = q('query').value.trim().toLowerCase();
  return requests.state.items.filter(item => visible(item,requests.view)
    && [item.title,item.originalTitle,item.source,item.platform,item.tags,topicPreview(item.body)].some(value => value?.toLowerCase().includes(query)))
    .sort((a,b) => (a.method === '已有稿件') - (b.method === '已有稿件') ||
      (b.published || b.created).localeCompare(a.published || a.created));
}
function renderNavigation() {
  q('navigation').replaceChildren(...Object.entries(views).flatMap(([key,label],i) => {
    const item = node('button','nav-item');
    item.type = 'button';
    item.append(node('span','',label),node('span','',String(requests.state.items.filter(entry => visible(entry,key)).length)));
    if (requests.view === key) item.setAttribute('aria-current','page');
    item.addEventListener('click',() => {
      requests.view = key;
      render();
    });
    return i === 3 ? [node('div','nav-separator'),item] : [item];
  }));
}
function renderList() {
  const entries = filtered();
  q('count').textContent = entries.length+' 条';
  const rows = entries.map(item => {
    const row = node('button','topic');
    row.type = 'button';
    row.setAttribute('aria-pressed',String(requests.active === item.id));
    const copy = node('span');
    copy.append(node('span','topic-title',item.title || item.originalTitle));
    const preview = topicPreview(item.body);
    if (preview) copy.append(node('span','topic-preview',preview));
    else if (item.method === '待补素材') copy.append(node('span','topic-preview','待补原文详情'));
    copy.append(node('span','meta',[categoryNames[item.category],item.platform || item.source,date(item.published),item.index ? '新闻索引' : ''].filter(Boolean).join(' · ')));
    row.append(copy);
    const image = item.assets.find(asset => asset.kind === 'image');
    if (image) {
      const thumb = node('img','thumb');
      thumb.alt = '';
      thumb.loading = 'lazy';
      thumb.src = image.url;
      thumb.addEventListener('error',() => thumb.replaceWith(node('span','thumb-empty','素材')));
      row.append(thumb);
    } else {
      row.append(node('span','thumb-empty',item.video || item.assets.some(asset => asset.kind==='video') ? '视频' : '资讯'));
    }
    row.addEventListener('click',() => {
      requests.active = item.id;
      updateSelection();
      renderEditor(item);
      if (matchMedia('(max-width: 830px)').matches) q('detail').scrollIntoView({block:'start'});
    });
    return row;
  });
  q('items').replaceChildren(...(rows.length ? rows : [node('p','empty','没有符合条件的选题。')]));
}
function updateSelection() {
  const entries = filtered();
  [...q('items').children].forEach((row,i) => {
    if (row.matches('button')) row.setAttribute('aria-pressed',String(entries[i]?.id === requests.active));
  });
}
function field(label,id,value,options={}) {
  const group = node('div','field');
  const heading = node('div','label-row');
  const text = node('label','',label);
  text.htmlFor = id;
  heading.append(text);
  const input = node(options.rows ? 'textarea' : 'input');
  input.id = id;
  if (options.rows) input.rows = options.rows;
  if (options.placeholder) input.placeholder = options.placeholder;
  if (options.max) input.maxLength = options.max;
  input.value = value || '';
  group.append(heading,input);
  return {group,heading,input};
}
function replaceItem(item) {
  requests.state.items = requests.state.items.map(old => old.id===item.id ? item : old);
}
function renderEditor(item) {
  const editor = q('detail');
  editor.replaceChildren();
  if (!item) {
    editor.append(node('p','empty','从列表选一条资讯开始编辑。'));
    return;
  }
  const draft = requests.dirty.get(item.id) || item;
  const head = node('div','editor-head');
  head.append(node('h2','','文案编辑'),node('span','method',item.method || '草稿'));
  editor.append(head);
  if (item.originalTitle && item.originalTitle !== item.title) editor.append(node('p','original',item.originalTitle));

  const form = node('form','editor-form');
  const title = field('标题','draft-title',draft.title,{max:220});
  const body = field('正文','draft-body',draft.body,{rows:7,max:7000,
    placeholder:item.method === '待补素材' ? '已获取标题，等待原文详情。可补充说明后生成。' : undefined});
  const tags = field('话题','draft-tags',draft.tags,{max:600});
  const charCount = node('span','field-hint');
  title.heading.append(charCount);
  const values = () => ({title:title.input.value,body:body.input.value,tags:tags.input.value});
  const count = () => {charCount.textContent = [...title.input.value].length + ' 字';};
  count();
  form.addEventListener('input',() => {requests.dirty.set(item.id,values());count();});
  form.addEventListener('submit',event => event.preventDefault());
  form.append(title.group,body.group,tags.group);
  editor.append(form);
  const controls = node('div','editor-actions');
  const patch = async (status,control) => {
    await busy(control,async () => {
      const saved = await api('items/'+item.id,'PATCH',{...values(),status});
      requests.dirty.delete(item.id);
      replaceItem(saved);
      notice(status === 'shortlist' ? '已加入入选池' : status === 'archived' ? '已跳过' : '已保存');
      render(true);
    });
  };
  controls.append(
    button('复制文案','primary',async event => {
      await busy(event.currentTarget,async () => {
        const draft = values();
        const body = publicationCopy(draft.body);
        if (!body) throw new Error('这条选题还没有正文');
        await navigator.clipboard.writeText([draft.title,body,draft.tags].map(publicationCopy).filter(Boolean).join('\n\n'));
        notice('标题、正文和话题已复制');
      });
    }),
    button('保存','secondary',event => patch(item.status,event.currentTarget)),
    button(item.status === 'shortlist' ? '移回待筛选' : '加入入选','secondary',event => patch(item.status === 'shortlist' ? 'inbox' : 'shortlist',event.currentTarget)),
    button(item.status === 'archived' ? '恢复' : '跳过','quiet',event => patch(item.status === 'archived' ? 'inbox' : 'archived',event.currentTarget))
  );
  editor.append(controls);
  const references = node('div','external-links');
  references.append(link(item.index && !item.detailUrl ? '打开新闻索引结果' : '打开原文',item.detailUrl || item.url));
  references.append(button('用于公众号写作','quiet',()=>{
    const current=values();
    try {
      sessionStorage.setItem('topic-desk:wechat:import',JSON.stringify({topic:current.title,
        source:item.platform || item.source,url:item.detailUrl || item.url,
        notes:(topicPreview(current.body)||'需核实：先打开原文提取事实').replaceAll('|','｜')}));
      location.href='./wechat/';
    } catch {notice('浏览器暂时无法带入选题');}
  }));
  if (item.video && item.video !== item.url) references.append(link('打开视频',item.video));
  if (item.socialLink) references.append(link('社媒原帖',item.socialLink));
  references.append(button('导出 Markdown','quiet',()=>{
    const current=values();
    const content=[current.title && '# '+publicationCopy(current.title),publicationCopy(current.body),publicationCopy(current.tags)].filter(Boolean).join('\n\n');
    const download=URL.createObjectURL(new Blob([content+'\n'],{type:'text/markdown; charset=utf-8'}));
    const anchor=node('a');
    anchor.href=download;
    anchor.download=(current.title || '小红书草稿').replace(/[\\/]/g,'-')+'.md';
    anchor.click();
    setTimeout(()=>URL.revokeObjectURL(download),1000);
  }));
  if (item.method !== '已有稿件') references.append(button(item.method === '待补素材' ? '补说明生成文案' : '重新生成','quiet',() => rewriteDialog(item)));
  editor.append(references);
  renderMedia(item,editor);
}
function renderMedia(item,editor) {
  const section = node('section','media-section');
  const top = node('div','media-top');
  top.append(node('h2','','图片与视频'));
  const actions = node('div','actions');
  const picker = node('input');
  picker.type = 'file';
  picker.accept = '.jpg,.jpeg,.png,.webp,.gif,.avif,.mp4,.mov,.webm';
  picker.multiple = true;
  picker.hidden = true;
  const attachButton = button('添加本地素材','secondary',() => picker.click());
  picker.addEventListener('change',() => {
    void busy(attachButton,async () => {
      let updated;
      for (const file of picker.files) {
        updated = await api('items/'+item.id+'/attach','POST',file);
        replaceItem(updated);
      }
      if (updated && requests.active === item.id) renderEditor(updated);
      if (updated) notice('素材已附到选题');
    });
  });
  actions.append(picker,attachButton);
  top.append(actions);
  section.append(top);
  if (!item.assets.length) {
    section.append(node('p','field-hint',item.video ? '视频可从原始链接打开。' : '暂无图片或视频，可以保留为图文选题。'));
  } else {
    const grid = node('div','media-grid');
    item.assets.forEach((asset,index) => {
      const card = node('div','media-card');
      if (asset.kind === 'image') {
        const img = node('img');
        img.alt = asset.label || '来源配图';
        img.loading = 'lazy';
        img.src = asset.url;
        img.addEventListener('error',() => img.remove());
        card.append(img);
      } else if (asset.kind === 'video' && asset.local) {
        const video = node('video');
        video.controls = true;
        video.preload = 'none';
        video.src = asset.url;
        card.append(video);
      }
      const assetLink = link(asset.label || (asset.kind === 'video' ? '视频 '+(index+1) : '图片 '+(index+1)),asset.url,'asset-link');
      if (asset.local) assetLink.download = asset.label || '';
      card.append(assetLink);
      grid.append(card);
    });
    section.append(grid);
  }
  editor.append(section);
}

function render(force=false) {
  renderNavigation();
  q('page-title').textContent = views[requests.view];
  const {state} = requests;
  q('collect').disabled = Boolean(state.collecting);
  q('collect').textContent = state.collecting ? '正在获取资讯…' : '一键获取资讯';
  const newCount = state.added || 0;
  q('retention').value = state.retention || '30';
  const failed = state.reports.filter(report => report.state === 'failed').length;
  q('run-info').textContent = state.collecting ? '正在获取原始资讯并生成文案'
    : state.lastRun ? ['云端更新 '+date(state.lastRun,format),'新增 '+newCount+' 条',failed ? failed+' 个来源未返回' : ''].filter(Boolean).join(' · ')
    : '体育新闻、球星动态与流媒体预告';
  const entries = filtered();
  const item = entries.find(entry => entry.id === requests.active) || entries[0];
  if (item?.id !== requests.active || force) {
    requests.active = item?.id || null;
    renderEditor(item);
  }
  renderList();
  if (q('dialog').open && q('dialog-title').textContent === '来源与采集记录') renderReports();
}
async function refresh(force=false) {
  requests.state = await api('state');
  render(force);

}
async function busy(control,work) {
  control.disabled = true;
  try {await work();}
  catch (error) {notice(error.message);}
  finally {control.disabled = false;}
}
function dialog(title,content) {
  q('dialog-title').textContent = title;
  q('dialog-body').replaceChildren(content);
  q('dialog').showModal();
}
function dialogForm(label,fields,submit) {
  const form = node('form','dialog-form');
  const go = node('button','button primary',label);
  form.append(...fields.map(entry => entry.group),go);
  form.addEventListener('submit',event => {
    event.preventDefault();
    void busy(go,submit);
  });
  return form;
}
function rewriteDialog(item) {
  const caption = field('原帖配文或素材说明','rewrite-caption',item.summary,{rows:4,max:4000});
  const form = dialogForm('生成文案',[caption],async () => {
    const updated = await api('items/'+item.id+'/rewrite','POST',{caption:caption.input.value});
    q('dialog').close();
    requests.dirty.delete(item.id);
    replaceItem(updated);
    render(true);
    notice('文案已重新生成');
  });
  dialog('生成文案',form);
}
function renderReports() {
  const container = node('div');
  const reports = requests.state.reports;
  container.append(link('查看云端采集任务','https://github.com/dexter-cuijian/dexter-cuijian.github.io/actions/workflows/topic-desk.yml'));
  if (!reports.length) container.append(node('p','empty','点击「一键获取资讯」后查看各来源结果。'));
  reports.forEach(report => {
    const row = node('div','report');
    const result = report.state === 'running' ? '采集中' : report.state === 'ok'
      ? '获取 '+report.count+' 条'+(Number.isInteger(report.added)?' · 新增 '+report.added+' 条':'') : '未获取';
    row.append(node('span','',report.name),node('span','',[result,report.message].filter(Boolean).join(' · ')));
    container.append(row);
  });
  q('dialog-body').replaceChildren(container);
}

q('collect').addEventListener('click',async event => {
  const control = event.currentTarget;
  await busy(control,async () => {
    control.textContent='正在在线采集…';
    q('run-info').textContent='正在重新采集资讯，本轮完成后自动更新';
    const result=await api('collect','POST');
    await refresh();
    notice('本轮采集完成 · '+result.successful+' 个来源返回 · 新增 '+result.added+' 条');
  });
  render();
});
q('add').addEventListener('click',() => {
  const url = field('Instagram 帖子或 Reel 链接，每行一条','ig-url','',{rows:4,max:1600,placeholder:'https://www.instagram.com/p/…/'});
  url.input.required = true;
  const caption = field('原帖配文或素材说明（选填）','ig-caption','',{rows:4,max:4000});
  dialog('导入 Instagram 原帖',dialogForm('导入并生成文案',[url,caption],async () => {
    const result = await api('instagram','POST',{url:url.input.value,caption:caption.input.value});
    q('dialog').close();
    requests.state = await api('state');
    const selected = requests.state.items.find(item => item.id === result.id);
    requests.view = selected?.status === 'archived' ? 'archived' : selected?.category || 'social';
    q('query').value = '';
    requests.active = result.id;
    render(true);
    notice(result.message || '原帖已导入');
  }));
});
q('accounts').addEventListener('click',() => {
  const accounts = field('Instagram 用户名，每行一个','ig-accounts',requests.state.accounts.join('\n'),{rows:10,max:2400});
  const groups = node('div','actions');
  for (const group of requests.state.accountGroups || []) {
    groups.append(button('加入'+group.name,'secondary',() => {
      const current = accounts.input.value.split(/\n/).map(handle => handle.trim().replace(/^@/,'')).filter(Boolean);
      const handles = [...new Set([...current,...group.handles])];
      if (handles.length > requests.state.accountLimit) return notice('最多添加 '+requests.state.accountLimit+' 个账号');
      accounts.input.value = handles.join('\n');
    }));
  }
  accounts.group.prepend(groups);
  dialog('关注账号',dialogForm('保存关注账号',[accounts],async () => {
    const result = await api('accounts','POST',{accounts:accounts.input.value.split(/\n/).map(name => name.trim()).filter(Boolean)});
    requests.state.accounts = result.accounts;
    q('dialog').close();
    notice('关注账号已保存');
  }));
});
q('sources').addEventListener('click',() => {
  dialog('来源与采集记录',node('div'));
  renderReports();
});
q('retention').addEventListener('change',async event=>{
  const select=event.currentTarget;
  await busy(select,async ()=>{
    await api('retention','POST',{retention:select.value});
    await refresh(true);
    notice('保留期限已更新');
  });
  select.value=requests.state.retention||'30';
});
q('close-dialog').addEventListener('click',() => q('dialog').close());
q('query').addEventListener('input',() => render());

void refresh(true).catch(error => notice(error.message));
