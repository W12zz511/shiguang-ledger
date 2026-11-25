/* 落地页：登录注册、轮播、计数动画、滚动显现 */
import { api, session } from './api.js';
import {
  $, $$, el, icon, initTheme, openModal, closeModal, toast, esc
} from './ui.js';

initTheme();

/* ------------------------------ 登录 / 注册 ------------------------------ */
let authMode = location.hash === '#register' ? 'register' : 'login';
let authModal = null;

function openAuth(mode = 'login') {
  authMode = mode === 'register' ? 'register' : 'login';
  const body = el('div');
  body.innerHTML = `
    <div class="auth-tabs" id="authTabs">
      <button data-mode="login" class="${authMode === 'login' ? 'active' : ''}">登录</button>
      <button data-mode="register" class="${authMode === 'register' ? 'active' : ''}">注册</button>
    </div>
    <form id="authForm" class="stack" novalidate>
      <div class="field">
        <label>用户名</label>
        <input class="input" id="authUser" autocomplete="username" placeholder="3–20 位字母、数字或中文" maxlength="20">
      </div>
      <div class="field ${authMode === 'register' ? '' : 'hidden'}" id="emailField">
        <label>邮箱（选填）</label>
        <input class="input" id="authEmail" type="email" autocomplete="email" placeholder="you@example.com">
      </div>
      <div class="field">
        <label>密码</label>
        <input class="input" id="authPass" type="password" autocomplete="current-password" placeholder="至少 6 位">
      </div>
      <div class="error-text" id="authError"></div>
      <button class="btn btn-primary btn-block btn-lg" id="authSubmit" type="submit">${authMode === 'login' ? '登录并进入' : '创建账本'}</button>
    </form>
    <div class="demo-tip">
      没有账号？<button type="button" data-mode="register" id="switchMode">立即注册</button>
      <span style="margin:0 6px">·</span>
      <button type="button" id="useDemo">使用演示账号</button>
    </div>`;

  const form = $('#authForm', body);
  const errorEl = $('#authError', body);
  const submit = $('#authSubmit', body);

  function setMode(mode) {
    authMode = mode;
    $$('#authTabs button', body).forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
    $('#emailField', body).classList.toggle('hidden', mode !== 'register');
    submit.textContent = mode === 'login' ? '登录并进入' : '创建账本';
    $('#switchMode', body).textContent = mode === 'login' ? '立即注册' : '去登录';
    errorEl.textContent = '';
    setTimeout(() => $('#authUser', body).focus(), 30);
  }

  $$('#authTabs button', body).forEach((btn) => btn.addEventListener('click', () => setMode(btn.dataset.mode)));
  $('#switchMode', body).addEventListener('click', () => setMode(authMode === 'login' ? 'register' : 'login'));
  $('#useDemo', body).addEventListener('click', () => demoLogin());

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = $('#authUser', body).value.trim();
    const password = $('#authPass', body).value;
    const email = $('#authEmail', body).value.trim();
    if (!username || !password) {
      errorEl.textContent = '请填写用户名和密码';
      return;
    }
    submit.disabled = true;
    submit.textContent = authMode === 'login' ? '登录中…' : '创建中…';
    try {
      const data = authMode === 'login'
        ? await api.login(username, password)
        : await api.register({ username, password, email });
      session.save(data.token, data.user);
      toast(authMode === 'login' ? '登录成功，正在进入工作台' : '账本创建成功，正在进入');
      setTimeout(() => { location.href = '/app.html'; }, 320);
    } catch (err) {
      errorEl.textContent = err.message;
      submit.disabled = false;
      submit.textContent = authMode === 'login' ? '登录并进入' : '创建账本';
    }
  });

  authModal = openModal({
    title: authMode === 'login' ? '欢迎回来' : '创建你的账本',
    subtitle: authMode === 'login' ? '登录后继续记录你的每一笔' : '注册即得一套默认分类与四个账户',
    body,
    onClose: () => { authModal = null; }
  });
  setTimeout(() => $('#authUser', body)?.focus(), 80);
}

async function demoLogin() {
  try {
    const data = await api.login('demo', '123456');
    session.save(data.token, data.user);
    toast('已登录演示账号，数据正在加载');
    setTimeout(() => { location.href = '/app.html'; }, 300);
  } catch (err) {
    toast(err.message, 'error');
  }
}

// 入口按钮
$('#navLogin')?.addEventListener('click', () => {
  if (session.token) location.href = '/app.html';
  else openAuth('login');
});
$('#navStart')?.addEventListener('click', (e) => { e.preventDefault(); openAuth('register'); });
$('#heroStart')?.addEventListener('click', (e) => { e.preventDefault(); openAuth('register'); });
$('#demoEnter')?.addEventListener('click', demoLogin);
$('#ctaDemo')?.addEventListener('click', demoLogin);

/* ------------------------------ 移动端菜单 ------------------------------ */
const landingMenu = $('#landingMenu');
const landingMenuBtn = $('#landingMenuBtn');
const setLandingMenu = (open) => {
  landingMenu?.classList.toggle('open', open);
  landingMenuBtn?.setAttribute('aria-expanded', String(open));
};
landingMenuBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  setLandingMenu(!landingMenu?.classList.contains('open'));
});
landingMenu?.addEventListener('click', (e) => {
  if (e.target.closest('a, button')) setLandingMenu(false);
});
document.addEventListener('click', (e) => {
  if (!e.target.closest('#landingMenu, #landingMenuBtn')) setLandingMenu(false);
});
$('#menuLogin')?.addEventListener('click', () => openAuth(session.token ? 'login' : 'register'));
$$('a[href="#register"]').forEach((a) => a.addEventListener('click', (e) => {
  e.preventDefault();
  openAuth('register');
}));

if (session.token) {
  const navLogin = $('#navLogin');
  if (navLogin) {
    navLogin.textContent = '工作台';
    navLogin.onclick = () => { location.href = '/app.html'; };
  }
}

if (['#login', '#register'].includes(location.hash)) {
  openAuth(location.hash === '#register' ? 'register' : 'login');
}
window.addEventListener('hashchange', () => {
  if (['#login', '#register'].includes(location.hash) && !authModal) {
    openAuth(location.hash === '#register' ? 'register' : 'login');
  }
});

/* ------------------------------ 轮播 ------------------------------ */
const track = $('#carTrack');
const slides = $$('.slide', track);
let index = 0;
let autoTimer = null;

function buildDots() {
  const dots = $('#carDots');
  dots.innerHTML = slides.map((_, i) => `<button data-i="${i}" aria-label="第 ${i + 1} 张" class="${i === index ? 'active' : ''}"></button>`).join('');
  dots.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    go(Number(b.dataset.i));
    restartAuto();
  }));
}

function go(next) {
  index = (next + slides.length) % slides.length;
  track.style.transform = `translateX(-${index * 100}%)`;
  $$('#carDots button').forEach((b, i) => b.classList.toggle('active', i === index));
  const bar = $('#carProgressBar');
  const label = $('#carIndex');
  if (bar) bar.style.width = `${((index + 1) / slides.length) * 100}%`;
  if (label) label.textContent = `${String(index + 1).padStart(2, '0')} / ${String(slides.length).padStart(2, '0')}`;
}

function restartAuto() {
  clearInterval(autoTimer);
  autoTimer = setInterval(() => go(index + 1), 6000);
}

if (slides.length) {
  buildDots();
  go(0);
  restartAuto();
  $('#carPrev')?.addEventListener('click', () => { go(index - 1); restartAuto(); });
  $('#carNext')?.addEventListener('click', () => { go(index + 1); restartAuto(); });
  $('#carousel')?.addEventListener('mouseenter', () => clearInterval(autoTimer));
  $('#carousel')?.addEventListener('mouseleave', restartAuto);
  // 触屏滑动
  let startX = 0;
  const carousel = $('#carousel');
  carousel.addEventListener('touchstart', (e) => { startX = e.touches[0].clientX; }, { passive: true });
  carousel.addEventListener('touchend', (e) => {
    const delta = e.changedTouches[0].clientX - startX;
    if (Math.abs(delta) > 50) { go(index + (delta < 0 ? 1 : -1)); restartAuto(); }
  }, { passive: true });
}

/* ------------------------------ 数字计数 ------------------------------ */
function animateCount(node) {
  const target = Number(node.dataset.count) || 0;
  const suffix = node.dataset.suffix || '+';
  const start = performance.now();
  const duration = 1100;
  const tick = (now) => {
    const p = Math.min(1, (now - start) / duration);
    const value = Math.round(target * (1 - Math.pow(1 - p, 3)));
    node.textContent = `${value}${suffix}`;
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  // 兜底：即使 rAF 被节流，也保证最终显示真实数值
  setTimeout(() => { node.textContent = `${target}${suffix}`; }, duration + 150);
}

const counters = $$('[data-count]');
if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver((entries, observer) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      animateCount(entry.target);
      observer.unobserve(entry.target);
    });
  }, { threshold: 0.4 });
  counters.forEach((node) => io.observe(node));
} else {
  counters.forEach(animateCount);
}

/* ------------------------------ 滚动显现 ------------------------------ */
if ('IntersectionObserver' in window) {
  const revealTargets = $$('.feature, .section-head, .carousel');
  revealTargets.forEach((node, i) => {
    node.classList.add('reveal');
    node.style.transitionDelay = `${Math.min(i % 4, 3) * 60}ms`;
  });
  const ro = new IntersectionObserver((entries, observer) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('in');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12 });
  revealTargets.forEach((node) => ro.observe(node));
}

/* ------------------------------ FAQ 手风琴 ------------------------------ */
const faqItems = $$('.faq-item');
faqItems.forEach((item) => {
  item.addEventListener('toggle', () => {
    if (!item.open) return;
    faqItems.forEach((other) => { if (other !== item) other.open = false; });
  });
});

/* ------------------------------ Hero 视差 ------------------------------ */
const preview = $('#previewCard');
const hero = $('.hero');
const canHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
if (preview && hero && canHover && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  hero.addEventListener('pointermove', (e) => {
    const rect = hero.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    preview.style.transform = `rotateY(${(-5 + x * 4).toFixed(2)}deg) rotateX(${(2 - y * 3).toFixed(2)}deg) translateY(-2px)`;
  });
  hero.addEventListener('pointerleave', () => { preview.style.transform = ''; });
}