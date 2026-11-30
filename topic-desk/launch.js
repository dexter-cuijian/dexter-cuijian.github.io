const local = 'http://127.0.0.1:8787';
const launcher = document.getElementById('launcher');
const connect = document.getElementById('connect');
const workspace = document.getElementById('workspace');
const status = document.getElementById('status');
let frame;
let timeout;

function openDesk() {
  connect.disabled = true;
  status.textContent = '正在连接本机。如果浏览器询问访问权限，请允许。';
  frame = document.createElement('iframe');
  frame.title = '小红书选题台';
  frame.referrerPolicy = 'unsafe-url';
  frame.allow = 'loopback-network; local-network; clipboard-write';
  frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-downloads allow-popups allow-popups-to-escape-sandbox');
  frame.src = local + '/pages-embed';
  workspace.replaceChildren(frame);
  timeout = setTimeout(() => {
    frame.remove();
    frame = undefined;
    connect.disabled = false;
    status.textContent = '未连上本机。请启动选题台并检查浏览器权限，也可以直接打开本机版。';
  },18000);
}

connect.addEventListener('click',openDesk);
window.addEventListener('message',event => {
  if (event.origin !== local || !frame || event.source !== frame.contentWindow || event.data !== 'topic-desk:ready') return;
  clearTimeout(timeout);
  workspace.hidden = false;
  launcher.hidden = true;
});
