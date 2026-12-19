/**
 * Weibo Crawler Web Console - Interactive Logic
 */

// Application State
const state = {
  currentTab: 'dashboard',
  navGroup: 'crawler',
  configMode: 'form', // 'form' or 'json'
  currentConfig: null,
  rawConfigText: '',
  status: {},
  users: [],
  dataPage: 1,
  dataPageSize: 10,
  autoScroll: true,
  logFilterLevel: 'ALL',
  logFilterKeyword: '',
  publishPics: [],
  publishPostsSource: 'remote',
  publishPostsPage: 1,
  publishPostsLoading: false,
  publishPostsRequest: 0,
  followingPostsPage: 1,
  followingPostsLoading: false,
  followingPostsRequest: 0,
  followingCursors: [''],
  followingNextCursor: '',
  followingHasMore: false,
  followingLongText: {},
  followingExpanded: {},
  followingUsers: [],
  followingUsersPage: 0,
  followingUsersHasMore: false,
  followingUsersTotal: 0,
  followingUsersFiltered: false,
  followingUsersLoading: false,
  followingUsersRequest: 0,
  followingUsersLoaded: false,
  followingUsersError: '',
  publishStatus: null,
  chatStatus: null,
  chatContacts: [],
  chatUnfollowBox: false,
  chatActiveTargetId: '',
  chatActiveTargetName: '',
  chatActiveIsGroup: false,
  chatSelectedFile: null,
  chatMessages: [],
  chatMessagesLoaded: false,
  chatMessageRequest: 0,
  chatVoicesOnly: false,
  chatVoiceDownloading: false,
  chatVoiceDirectory: null,
  chatMessagesLoading: false,
  chatContactsLoading: false,
  chatContactsRequest: 0
};

// DOM Content Loaded Initializer
document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  initNavigation();
  initModals();
  initControlButtons();
  initPublishCenter();
  initFollowingCenter();
  initChatCenter();
  initConfigCenter();
  initUsersManager();
  initLogStreamer();
  initDataExplorer();
  initApiDocs();

  // Start polling
  fetchStatus();
  setInterval(fetchStatus, 1500);

  // Load initial data
  fetchUsers();
  fetchConfig();
});

// Toast System
function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  const icon = type === 'success' ? '✅' : (type === 'error' ? '❌' : 'ℹ️');
  toast.innerHTML = `<span>${icon}</span> <span>${escapeHtml(message)}</span>`;

  container.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 4000);
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Refresh stability: a refresh keeps the content that is already on screen, and only a list
// without content gets a fixed-size skeleton instead of a short placeholder.
function setRefreshBusy(el, busy, keepContent = false) {
  if (!el) return;
  el.setAttribute('aria-busy', busy ? 'true' : 'false');
  el.classList.toggle('wb-is-refreshing', !!(busy && keepContent));
}

function setRefreshIcon(id, busy) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.toggle('is-loading', !!busy);
  el.setAttribute('aria-busy', busy ? 'true' : 'false');
}

function renderLoadingSkeleton(kind, label) {
  const text = escapeHtml(label || '正在加载…');
  const line = (width, small) => `<span class="wb-skeleton-line${small ? ' wb-skeleton-line-sm' : ''}" style="width: ${width};"></span>`;
  const actions = '<div class="wb-skeleton-actions"><span class="wb-skeleton-pill"></span><span class="wb-skeleton-pill wb-skeleton-pill-sm"></span></div>';
  let body = '';
  if (kind === 'following-feed') {
    const rows = [['38%', '92%', '70%', false], ['46%', '84%', '58%', true], ['34%', '96%', '76%', false]];
    body = rows.map(row => `<div class="wb-skeleton-post"><span class="wb-skeleton-avatar"></span><div class="wb-skeleton-copy">${line(row[0], true)}${line(row[1])}${line(row[2])}${row[3] ? '<span class="wb-skeleton-media"></span>' : ''}${actions}</div></div>`).join('');
  } else if (kind === 'publish-feed') {
    const rows = [['42%', '88%', '64%'], ['36%', '94%', '52%'], ['48%', '80%', '72%']];
    body = rows.map(row => `<div class="wb-skeleton-post"><div class="wb-skeleton-copy">${line(row[0], true)}${line(row[1])}${line(row[2])}${actions}</div></div>`).join('');
  } else if (kind === 'following-users') {
    const rows = [['62%', '34%'], ['54%', '28%'], ['70%', '40%'], ['48%', '30%'], ['66%', '36%'], ['58%', '32%']];
    body = rows.map(row => `<div class="wb-skeleton-row"><span class="wb-skeleton-avatar wb-skeleton-avatar-sm"></span><div class="wb-skeleton-copy">${line(row[0])}${line(row[1], true)}</div></div>`).join('');
  } else if (kind === 'chat-contacts') {
    const rows = [['58%', '76%'], ['46%', '64%'], ['66%', '82%'], ['52%', '70%'], ['60%', '58%']];
    body = rows.map(row => `<div class="wb-skeleton-contact"><span class="wb-skeleton-avatar"></span><div class="wb-skeleton-copy">${line(row[0])}${line(row[1], true)}</div></div>`).join('');
  } else if (kind === 'chat-messages') {
    const rows = [['40%', false], ['34%', true], ['46%', false], ['30%', true]];
    body = rows.map(row => `<div class="wb-skeleton-message${row[1] ? ' is-right' : ''}">${line(row[0], true)}<span class="wb-skeleton-bubble"></span></div>`).join('');
  }
  return `<div class="wb-skeleton wb-skeleton-${kind}" role="status" aria-label="${text}"><span class="wb-sr-only">${text}</span>${body}</div>`;
}
// Theme Switcher
function initTheme() {
  const savedTheme = localStorage.getItem('weibo_console_theme') || 'dark';
  document.documentElement.setAttribute('data-theme', savedTheme);

  document.getElementById('theme-toggle-btn').addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme');
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('weibo_console_theme', next);
  });
}
// Navigation Tabs & Routing
function initNavigation() {
  const navItems = document.querySelectorAll('.nav-item');
  const topNav = document.querySelector('.top-nav');
  const topGroupButtons = topNav ? topNav.querySelectorAll('.top-nav-group') : [];
  const sidebarGroups = document.querySelectorAll('.sidebar-group');
  const pageViews = document.querySelectorAll('.page-view');
  const pageTitle = document.getElementById('page-title');
  const pageSubtitle = document.getElementById('page-subtitle');

  const titles = {
    dashboard: { title: '总览控制', subtitle: '监控爬虫实时运行状态与全局任务调度' },
    publish: { title: '我的微博', subtitle: '分享微博，查看发布记录与我的微博' },
    following: { title: '全部关注', subtitle: '浏览我关注账号的最新微博' },
    chat: { title: '私信', subtitle: '收发私信和群聊消息，下载语音文件' },
    targets: { title: '目标管理', subtitle: '维护微博采集目标用户队列与增量配置' },
    settings: { title: '参数配置', subtitle: '可视化调整所有爬虫参数或编辑 config.json 源码' },
    output: { title: '数据存储', subtitle: '配置结构化文本、数据库与 Webhook 目标介质及开关' },
    logs: { title: '实时日志', subtitle: '实时捕捉爬虫标准输出与错误排查' },
    data: { title: '数据预览', subtitle: '探索本地 SQLite 数据库中采集到的历史数据' },
    api: { title: 'RESTful API 接口中心', subtitle: '标准化 HTTP 接口调用规范、参数说明与系统集成' }
  };

  // The first tab of each group is its landing page.
  const navGroups = {
    crawler: ['dashboard', 'targets', 'settings', 'output', 'logs', 'data'],
    gateway: ['api'],
    'weibo-client': ['following', 'publish', 'chat']
  };
  const groupForTab = tab => Object.keys(navGroups).find(group => navGroups[group].includes(tab)) || 'crawler';

  function renderNavGroup(group) {
    if (!Object.prototype.hasOwnProperty.call(navGroups, group)) group = 'crawler';
    state.navGroup = group;
    topGroupButtons.forEach(button => {
      const selected = button.dataset.navGroup === group;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-expanded', selected ? 'true' : 'false');
    });
    sidebarGroups.forEach(panel => {
      panel.hidden = panel.dataset.navGroup !== group;
    });
  }

  function resolveTabFromUrl() {
    // 1. Pathname: /targets, /console/targets, /output, /api-docs, etc.
    const pathname = window.location.pathname.replace(/^\/+|\/+$/g, '');
    if (pathname) {
      const parts = pathname.split('/');
      const lastSegment = parts[parts.length - 1];
      if (lastSegment === 'api' || lastSegment === 'api-docs' || lastSegment === 'docs') return 'api';
      if (titles[lastSegment]) return lastSegment;
    }

    // 2. Query param: ?tab=targets
    const urlParams = new URLSearchParams(window.location.search);
    const qTab = urlParams.get('tab');
    if (qTab) {
      if (qTab === 'api' || qTab === 'api-docs' || qTab === 'docs') return 'api';
      if (titles[qTab]) return qTab;
    }

    // 3. Hash: #targets
    const hashTab = window.location.hash.replace('#', '');
    if (hashTab) {
      if (hashTab === 'api' || hashTab === 'api-docs' || hashTab === 'docs') return 'api';
      if (titles[hashTab]) return hashTab;
    }

    return 'dashboard';
  }

  function switchTab(tab, updateHistory = true) {
    if (!titles[tab]) tab = 'dashboard';

    renderNavGroup(groupForTab(tab));
    navItems.forEach(n => {
      const isCurrent = n.dataset.tab === tab;
      n.classList.toggle('active', isCurrent);
      if (isCurrent) n.setAttribute('aria-current', 'page');
      else n.removeAttribute('aria-current');
    });

    pageViews.forEach(v => v.classList.remove('active'));
    const activeView = document.getElementById(`view-${tab}`);
    if (activeView) activeView.classList.add('active');

    state.currentTab = tab;
    if (tab !== 'following' && state.followingPostsLoading) {
      // Ignore a timeline response that arrives after the user left the page.
      state.followingPostsRequest++;
      state.followingPostsLoading = false;
      setRefreshBusy(document.getElementById('following-posts-list'), false);
      updateFollowingPager();
    }
    if (tab !== 'following' && state.followingUsersLoading) {
      state.followingUsersRequest++;
      state.followingUsersLoading = false;
      setRefreshBusy(document.getElementById('following-users-list'), false);
      updateFollowingUsersControls();
    }
    document.body.classList.toggle('weibo-client-view', tab === 'publish' || tab === 'following' || tab === 'chat');
    if (titles[tab]) {
      pageTitle.textContent = titles[tab].title;
      pageSubtitle.textContent = titles[tab].subtitle;
      document.title = `${titles[tab].title} - Weibo Crawler Web 控制台`;
    }

    // Update browser URL route
    if (updateHistory) {
      const targetUrl = tab === 'dashboard' ? '/' : (tab === 'api' ? '/api-docs' : `/${tab}`);
      if (window.location.pathname !== targetUrl) {
        window.history.pushState({ tab }, '', targetUrl);
      }
    }

    // Tab specific refresh
    if (tab === 'publish') loadPublishView();
    if (tab === 'following') loadFollowingView();
    if (tab === 'chat') loadChatView();
    if (tab === 'targets') fetchUsers();
    if (tab === 'settings' || tab === 'output') fetchConfig();
    if (tab === 'logs') fetchLogs();
    if (tab === 'data') fetchData();
    if (tab === 'api') {
      const baseEl = document.getElementById('api-base-url-display');
      if (baseEl) baseEl.textContent = window.location.origin;
    }
  }

  // Open the group landing page and synchronize the sidebar via switchTab.
  topGroupButtons.forEach(button => {
    button.addEventListener('click', () => {
      const defaultTab = navGroups[button.dataset.navGroup]?.[0];
      if (defaultTab && defaultTab !== state.currentTab) switchTab(defaultTab);
    });
  });

  // Bind click handlers to submenu items.
  navItems.forEach(item => {
    item.addEventListener('click', event => {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const tab = item.dataset.tab;
      if (tab !== state.currentTab) switchTab(tab);
    });
  });

  // Handle browser back/forward buttons
  window.addEventListener('popstate', (e) => {
    const tab = (e.state && e.state.tab) || resolveTabFromUrl();
    switchTab(tab, false);
  });

  // Initial tab resolution on page load
  const initialTab = resolveTabFromUrl();
  switchTab(initialTab, false);
}
// Status & Process Controls
async function fetchStatus() {
  try {
    const res = await fetch('/api/status');
    const json = await res.json();
    if (json.code === 200) {
      updateStatusUI(json.data);
    }
  } catch (err) {
    console.error('Failed to fetch status:', err);
  }
}

function updateStatusUI(data) {
  state.status = data;
  const isRunning = data.is_running;

  // Radar dot & sidebar text
  const radar = document.getElementById('sidebar-radar');
  const sidebarText = document.getElementById('sidebar-status-text');
  if (isRunning) {
    radar.className = 'radar-dot running';
    sidebarText.textContent = '运行中';
  } else if (data.status === 'STOPPED') {
    radar.className = 'radar-dot stopped';
    sidebarText.textContent = '已停止';
  } else {
    radar.className = 'radar-dot';
    sidebarText.textContent = '空闲中';
  }

  // Dashboard banner
  const metaStatus = document.getElementById('meta-status');
  metaStatus.textContent = isRunning ? 'RUNNING 运行中' : `${data.status} ${isRunning ? '' : '(空闲)'}`;
  metaStatus.style.color = isRunning ? 'var(--accent-emerald)' : (data.status === 'FAILED' ? 'var(--accent-rose)' : 'var(--text-muted)');

  document.getElementById('meta-pid').textContent = data.pid || '-';
  document.getElementById('meta-start-time').textContent = data.start_time || '-';
  document.getElementById('meta-current-user').textContent = data.current_user || (isRunning ? '初始化中...' : '-');

  // Metrics
  if (data.metrics) {
    document.getElementById('stat-user-count').textContent = data.metrics.user_count || 0;
    document.getElementById('stat-weibo-count').textContent = data.metrics.total_weibos || 0;
    document.getElementById('stat-log-count').textContent = data.metrics.log_entries_count || 0;
  }

  // Duration
  const durSec = data.duration || 0;
  const m = Math.floor(durSec / 60);
  const s = durSec % 60;
  document.getElementById('stat-duration').textContent = `${m > 0 ? m + 'm ' : ''}${s}s`;
  document.getElementById('stat-duration-sub').textContent = isRunning ? '任务持续执行中' : (data.start_time ? '最近一次耗时' : '未启动');

  // Button disabled states
  document.getElementById('btn-quick-start').disabled = isRunning;
  document.getElementById('btn-main-start').disabled = isRunning;
  document.getElementById('btn-quick-stop').disabled = !isRunning;
  document.getElementById('btn-main-stop').disabled = !isRunning;

  // Schedule / Continuous Monitor UI
  if (data.schedule) {
    const sched = data.schedule;
    const dashSchedEnabled = document.getElementById('dash-schedule-enabled');
    const dashSchedInterval = document.getElementById('dash-schedule-interval');
    const dashSchedStatus = document.getElementById('dash-schedule-status');

    if (dashSchedEnabled && document.activeElement !== dashSchedEnabled) {
      dashSchedEnabled.checked = !!sched.enabled;
    }
    if (dashSchedInterval && document.activeElement !== dashSchedInterval && sched.interval_minutes) {
      dashSchedInterval.value = String(sched.interval_minutes);
    }
    if (dashSchedStatus) {
      const risk = data.risk;
      if (risk && !isRunning) {
        const remMin = Math.ceil((risk.remaining_seconds || 0) / 60);
        dashSchedStatus.style.background = 'rgba(244, 63, 94, 0.16)';
        dashSchedStatus.style.color = 'var(--accent-rose)';
        dashSchedStatus.textContent = `⛔ 微博风控冷却中（${risk.reason || '风控'}）· 至 ${risk.risk_until_text || '-'}（约 ${remMin} 分钟）定时巡检暂停；手动启动将强制运行`;
      } else if (sched.enabled) {
        if (isRunning) {
          dashSchedStatus.style.background = 'rgba(16, 185, 129, 0.16)';
          dashSchedStatus.style.color = '#10b981';
          dashSchedStatus.textContent = `🟢 持续监听中 · 当前正在执行巡检抓取 (已完成 ${sched.run_count || 0} 轮定时巡检)`;
        } else {
          const rem = sched.next_run_in_seconds != null ? sched.next_run_in_seconds : (sched.interval_minutes * 60);
          const rm = Math.floor(rem / 60);
          const rs = rem % 60;
          dashSchedStatus.style.background = 'rgba(59, 130, 246, 0.16)';
          dashSchedStatus.style.color = '#93c5fd';
          dashSchedStatus.textContent = `🟢 持续监听已开启 · 下次巡检倒计时 ${rm}m ${rs}s (累计巡检 ${sched.run_count || 0} 轮)`;
        }
      } else {
        dashSchedStatus.style.background = 'rgba(148, 163, 184, 0.15)';
        dashSchedStatus.style.color = 'var(--text-dim)';
        dashSchedStatus.textContent = '⚪ 单次运行（爬完即停）';
      }
    }
  }

  // If on logs tab, fetch logs regularly
  if (state.currentTab === 'logs') {
    fetchLogs();
  }
}

function initControlButtons() {
  const handleStart = async (uidList = null) => {
    try {
      const body = uidList ? { user_id_list: uidList } : {};
      const res = await fetch('/api/service/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await res.json();
      if (data.success) {
        showToast(data.message, 'success');
      } else {
        showToast(data.message, 'error');
      }
      fetchStatus();
    } catch (e) {
      showToast('启动请求失败: ' + e, 'error');
    }
  };

  const handleStop = async () => {
    try {
      const res = await fetch('/api/service/stop', { method: 'POST' });
      const data = await res.json();
      showToast(data.message, data.success ? 'info' : 'error');
      fetchStatus();
    } catch (e) {
      showToast('停止请求失败: ' + e, 'error');
    }
  };

  const handleRestart = async () => {
    try {
      const res = await fetch('/api/service/restart', { method: 'POST' });
      const data = await res.json();
      showToast(data.message, data.success ? 'success' : 'error');
      fetchStatus();
    } catch (e) {
      showToast('重启请求失败: ' + e, 'error');
    }
  };

  document.getElementById('btn-quick-start').addEventListener('click', () => handleStart());
  document.getElementById('btn-main-start').addEventListener('click', () => handleStart());
  document.getElementById('btn-quick-stop').addEventListener('click', handleStop);
  document.getElementById('btn-main-stop').addEventListener('click', handleStop);
  document.getElementById('btn-quick-restart').addEventListener('click', () => handleRestart());
  document.getElementById('btn-main-restart').addEventListener('click', () => handleRestart());

  // Continuous Monitor / Auto-Schedule Controls on Dashboard
  const dashSchedEnabled = document.getElementById('dash-schedule-enabled');
  const dashSchedInterval = document.getElementById('dash-schedule-interval');
  const saveDashboardSchedule = async (runImm = false) => {
    const enabled = dashSchedEnabled ? dashSchedEnabled.checked : false;
    const interval_minutes = parseInt(dashSchedInterval ? dashSchedInterval.value : '30', 10) || 30;
    try {
      const res = await fetch('/api/schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled, interval_minutes, run_immediately: runImm })
      });
      const json = await res.json();
      if (json.code === 200) {
        showToast(json.message + (json.started_now ? '，并已启动首轮巡检！' : ''), 'success');
        const cfgSchedEnabled = document.getElementById('cfg-schedule-enabled');
        const cfgSchedInterval = document.getElementById('cfg-schedule-interval');
        if (cfgSchedEnabled) cfgSchedEnabled.checked = enabled;
        if (cfgSchedInterval) cfgSchedInterval.value = String(interval_minutes);
        fetchConfig();
        fetchStatus();
      } else {
        showToast(json.message || '保存监听设置失败', 'error');
      }
    } catch (e) {
      showToast('保存监听设置异常: ' + e, 'error');
    }
  };

  if (dashSchedEnabled) {
    dashSchedEnabled.addEventListener('change', () => {
      saveDashboardSchedule(dashSchedEnabled.checked);
    });
  }
  if (dashSchedInterval) {
    dashSchedInterval.addEventListener('change', () => {
      if (dashSchedEnabled && dashSchedEnabled.checked) {
        saveDashboardSchedule(false);
      }
    });
  }

  // Dashboard Cookie Test & Update
  document.getElementById('btn-test-cookie-dash').addEventListener('click', runCookieCheck);

  const syncModalAutoFields = () => {
    const autoCfg = (state.currentConfig && state.currentConfig.cookie_auto_config) || {};
    const modalAutoEnabled = document.getElementById('modal-cookie-auto-enabled');
    const modalAutoInterval = document.getElementById('modal-cookie-auto-interval');
    const modalBrowser = document.getElementById('select-modal-browser');
    if (modalAutoEnabled) modalAutoEnabled.checked = !!autoCfg.enabled;
    if (modalAutoInterval && autoCfg.interval_minutes !== undefined) {
      modalAutoInterval.value = String(autoCfg.interval_minutes);
    }
    if (modalBrowser && autoCfg.browser) {
      modalBrowser.value = autoCfg.browser;
    }
  };

  const quickImportBtn = document.getElementById('btn-quick-import-browser');
  if (quickImportBtn) {
    quickImportBtn.addEventListener('click', () => {
      syncModalAutoFields();
      openModal('modal-update-cookie');
      const modalBrowser = document.getElementById('select-modal-browser');
      if (modalBrowser) modalBrowser.value = 'auto';
      importCookieFromBrowser({
        browserSelectId: 'select-modal-browser',
        statusDivId: 'modal-browser-import-status',
        targetInputId: 'quick-cookie-input'
      });
    });
  }

  const openCookieBtn = document.getElementById('btn-open-cookie-modal');
  if (openCookieBtn) {
    openCookieBtn.addEventListener('click', () => {
      const currentCookie = (state.currentConfig && state.currentConfig.cookie) || document.getElementById('cfg-cookie')?.value || '';
      document.getElementById('quick-cookie-input').value = currentCookie;
      syncModalAutoFields();
      openModal('modal-update-cookie');
    });
  }

  const modalImportBtn = document.getElementById('btn-modal-import-browser');
  if (modalImportBtn) {
    modalImportBtn.addEventListener('click', () => {
      importCookieFromBrowser({
        browserSelectId: 'select-modal-browser',
        statusDivId: 'modal-browser-import-status',
        targetInputId: 'quick-cookie-input'
      });
    });
  }

  const confirmCookieBtn = document.getElementById('btn-confirm-update-cookie');
  if (confirmCookieBtn) {
    confirmCookieBtn.addEventListener('click', async () => {
      const newCookie = document.getElementById('quick-cookie-input').value.trim();
      const autoEnabled = document.getElementById('modal-cookie-auto-enabled')?.checked || false;
      const autoInterval = parseInt(document.getElementById('modal-cookie-auto-interval')?.value || '360', 10);
      const selectedBrowser = document.getElementById('select-modal-browser')?.value || 'auto';

      if (!newCookie && !autoEnabled) {
        showToast('请输入有效的 Cookie 字符串或开启浏览器自动更新', 'error');
        return;
      }

      confirmCookieBtn.disabled = true;
      confirmCookieBtn.textContent = '保存中...';

      try {
        // 1. 获取现有配置副本或从表单收集
        const current = state.currentConfig ? { ...state.currentConfig } : collectConfigForm();
        if (newCookie) {
          current.cookie = newCookie;
        }
        const prevAuto = current.cookie_auto_config || {};
        current.cookie_auto_config = {
          ...prevAuto,
          enabled: autoEnabled,
          browser: selectedBrowser,
          refresh_on_expire: prevAuto.refresh_on_expire !== undefined ? prevAuto.refresh_on_expire : true,
          check_before_start: prevAuto.check_before_start !== undefined ? prevAuto.check_before_start : true,
          interval_minutes: isNaN(autoInterval) ? 360 : autoInterval
        };

        // 2. 发送更新配置请求
        const res = await fetch('/api/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ parsed: current })
        });
        const json = await res.json();

        if (json.code === 200) {
          showToast('Cookie 与自动更新策略保存成功，正在进行连通性检测...', 'success');
          closeModal('modal-update-cookie');

          // 同步参数配置页面的 Cookie 输入框
          const cfgCookieInput = document.getElementById('cfg-cookie');
          if (cfgCookieInput && newCookie) cfgCookieInput.value = newCookie;

          // 重新拉取配置
          await fetchConfig();

          // 3. 自动触发即刻测试
          await runCookieCheck();
        } else {
          showToast(json.message || 'Cookie 保存失败', 'error');
        }
      } catch (e) {
        showToast('更新 Cookie 异常: ' + e, 'error');
      } finally {
        confirmCookieBtn.disabled = false;
        confirmCookieBtn.textContent = '保存并测试';
      }
    });
  }
}

async function importCookieFromBrowser({ browserSelectId, statusDivId, targetInputId, onFinish } = {}) {
  const browserSelect = document.getElementById(browserSelectId);
  const statusDiv = document.getElementById(statusDivId);
  const targetInput = document.getElementById(targetInputId);
  const browser = browserSelect ? browserSelect.value : 'auto';

  if (statusDiv) {
    statusDiv.style.display = 'block';
    statusDiv.style.background = 'rgba(59, 130, 246, 0.1)';
    statusDiv.style.color = '#93c5fd';
    statusDiv.innerHTML = '⏳ 正在尝试读取本地浏览器 Cookie 并进行连通性验证，请稍候...';
  }

  try {
    const res = await fetch('/api/cookie/import_browser', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ browser })
    });
    const json = await res.json();

    if (json.code === 200 && json.success) {
      if (targetInput) {
        targetInput.value = json.cookie;
      }
      if (statusDiv) {
        statusDiv.style.background = 'rgba(16, 185, 129, 0.12)';
        statusDiv.style.color = '#10b981';
        let accountTxt = json.user && json.user.screen_name ? ` (登录账号: ${json.user.screen_name})` : '';
        statusDiv.innerHTML = `✅ ${json.message}${accountTxt}`;
      }
      showToast(`已成功从 ${json.browser} 提取 Cookie！`, 'success');
      if (typeof onFinish === 'function') onFinish(json);
    } else {
      if (statusDiv) {
        statusDiv.style.background = 'rgba(244, 63, 94, 0.12)';
        statusDiv.style.color = '#f43f5e';
        statusDiv.innerHTML = `❌ ${json.message || '提取失败'}`;
      }
      showToast(json.message || '提取失败', 'error');
    }
  } catch (err) {
    if (statusDiv) {
      statusDiv.style.background = 'rgba(244, 63, 94, 0.12)';
      statusDiv.style.color = '#f43f5e';
      statusDiv.innerHTML = `❌ 提取异常: ${err}`;
    }
    showToast('提取异常: ' + err, 'error');
  }
}

function renderCookieAutoStatusBadge(autoConfig, autoStatus) {
  if (!autoConfig || !autoConfig.enabled) {
    return `<span style="margin-left: 10px; font-size: 0.78rem; color: var(--text-dim);">[自动更新: 未开启]</span>`;
  }
  const intervalTxt = autoConfig.interval_minutes > 0 ? `每 ${autoConfig.interval_minutes} 分钟同步` : '仅失效/启动前自动提取';
  const expireTxt = autoConfig.refresh_on_expire ? ' + 403失效热恢复' : '';
  return `<span style="margin-left: 10px; padding: 2px 8px; border-radius: 999px; background: rgba(59, 130, 246, 0.15); color: #93c5fd; font-size: 0.76rem; font-weight: 500;">🔄 自动更新已开启 (${intervalTxt}${expireTxt})</span>`;
}

function updateSettingsCookieAutoStatusUI(autoConfig, autoStatus) {
  const statusEl = document.getElementById('settings-cookie-auto-status');
  if (!statusEl) return;
  if (!autoConfig || !autoConfig.enabled) {
    statusEl.innerHTML = `⚪ <strong>自动更新当前未开启</strong> — 开启后可在遇到 403/过期时自动从本地浏览器提取最新 Cookie 热替换，或按指定周期后台同步。`;
    return;
  }
  const syncTime = (autoStatus && autoStatus.last_sync_time) ? autoStatus.last_sync_time : '尚未触发';
  const syncCount = (autoStatus && autoStatus.sync_count) || 0;
  const syncMsg = (autoStatus && autoStatus.last_sync_message) || '等待触发';
  statusEl.innerHTML = `🟢 <strong>自动更新守护运行中</strong> | 累计自动同步: <code>${syncCount}</code> 次 | 最近活动 (${syncTime}): <span style="color: var(--text-muted);">${escapeHtml(syncMsg)}</span>`;
}

async function fetchCookieAutoStatus() {
  try {
    const res = await fetch('/api/cookie/auto_config');
    const json = await res.json();
    if (json.code === 200) {
      updateSettingsCookieAutoStatusUI(json.config, json.status);
    }
  } catch (e) {
    // ignore
  }
}

async function runCookieCheck() {
  const banner = document.getElementById('cookie-status-banner');
  banner.innerHTML = '正在与微博官方服务器通信验证 Cookie，请稍候...';
  try {
    const res = await fetch('/api/cookie/check', { method: 'POST' });
    const json = await res.json();
    const badgeHtml = renderCookieAutoStatusBadge(json.auto_config, json.auto_status);
    updateSettingsCookieAutoStatusUI(json.auto_config, json.auto_status);
    if (json.valid) {
      banner.innerHTML = `<span style="color: var(--accent-emerald); font-weight: 600;">✅ ${json.message}</span>${badgeHtml}`;
      showToast(json.auto_refreshed ? '检测到原 Cookie 失效，已自动从浏览器提取并恢复！' : 'Cookie 连通性验证成功', 'success');
    } else {
      banner.innerHTML = `<span style="color: var(--accent-rose); font-weight: 600;">⚠️ ${json.message}</span>${badgeHtml}`;
      showToast(json.message, 'error');
    }
  } catch (err) {
    banner.innerHTML = `<span style="color: var(--accent-rose);">❌ 测试连接出错: ${err}</span>`;
  }
}

// User Targets Management
async function fetchUsers() {
  try {
    const res = await fetch('/api/users');
    const json = await res.json();
    if (json.code === 200) {
      state.users = json.data;
      renderUsersTable(state.users);
      populateUserFilterDropdown();
    }
  } catch (e) {
    console.error('Failed to fetch users:', e);
  }
}

function renderUsersTable(users) {
  const tbody = document.getElementById('users-tbody');
  if (!users || users.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: var(--text-dim); padding: 40px;">暂无目标用户，点击右上角添加或批量导入</td></tr>';
    return;
  }

  tbody.innerHTML = users.map(u => {
    const nameLetter = u.screen_name ? u.screen_name.charAt(0) : 'U';
    return `
      <tr>
        <td>
          <div class="user-badge">
            <div class="user-avatar-circle">${escapeHtml(nameLetter)}</div>
            <span>${escapeHtml(u.id)}</span>
          </div>
        </td>
        <td><strong>${escapeHtml(u.screen_name || '未备注')}</strong></td>
        <td><code>${escapeHtml(u.since_date || '使用全局设置')}</code></td>
        <td>${escapeHtml(u.query || '全部')}</td>
        <td style="text-align: right;">
          <div class="table-actions" style="justify-content: flex-end;">
            <a href="https://m.weibo.cn/u/${u.id}" target="_blank" class="btn btn-secondary btn-sm" title="打开主页">🔗</a>
            <button class="btn btn-outline-primary btn-sm btn-run-single" data-uid="${u.id}" title="仅爬取此用户">▶ 爬取</button>
            <button class="btn btn-secondary btn-sm btn-delete-user" data-uid="${u.id}" title="删除用户">🗑️</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  // Bind single run
  tbody.querySelectorAll('.btn-run-single').forEach(btn => {
    btn.addEventListener('click', () => {
      const uid = btn.getAttribute('data-uid');
      if (confirm(`确认立即针对博主 UID [${uid}] 启动爬取任务吗？`)) {
        startSingleUserCrawl(uid);
      }
    });
  });

  // Bind delete
  tbody.querySelectorAll('.btn-delete-user').forEach(btn => {
    btn.addEventListener('click', async () => {
      const uid = btn.getAttribute('data-uid');
      if (confirm(`确定要从爬取队列中移除博主 UID: ${uid} 吗？`)) {
        await deleteUser(uid);
      }
    });
  });
}

async function startSingleUserCrawl(uid) {
  try {
    const res = await fetch('/api/service/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id_list: [uid] })
    });
    const data = await res.json();
    showToast(data.message, data.success ? 'success' : 'error');
    fetchStatus();
  } catch (err) {
    showToast('启动单用户任务失败: ' + err, 'error');
  }
}

async function deleteUser(uid) {
  try {
    const res = await fetch(`/api/users/${uid}`, { method: 'DELETE' });
    const json = await res.json();
    if (json.code === 200) {
      showToast(json.message, 'success');
      fetchUsers();
    } else {
      showToast(json.message, 'error');
    }
  } catch (e) {
    showToast('删除失败: ' + e, 'error');
  }
}

function initUsersManager() {
  // Search filter
  document.getElementById('search-users-input').addEventListener('input', (e) => {
    const kw = e.target.value.trim().toLowerCase();
    if (!kw) {
      renderUsersTable(state.users);
      return;
    }
    const filtered = state.users.filter(u =>
      (u.id && u.id.includes(kw)) ||
      (u.screen_name && u.screen_name.toLowerCase().includes(kw))
    );
    renderUsersTable(filtered);
  });

  // Confirm Add User
  document.getElementById('btn-confirm-add-user').addEventListener('click', async () => {
    const uid = document.getElementById('modal-uid').value.trim();
    if (!uid || !/^\d+$/.test(uid)) {
      showToast('请输入合法的微博纯数字 ID', 'error');
      return;
    }
    const screenName = document.getElementById('modal-screen-name').value.trim();
    const sinceDate = document.getElementById('modal-since-date').value.trim();
    const query = document.getElementById('modal-query').value.trim();

    try {
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: uid,
          screen_name: screenName,
          since_date: sinceDate,
          query: query
        })
      });
      const json = await res.json();
      if (json.code === 200) {
        showToast(json.message, 'success');
        closeModal('modal-add-user');
        // Clear inputs
        document.getElementById('modal-uid').value = '';
        document.getElementById('modal-screen-name').value = '';
        fetchUsers();
      } else {
        showToast(json.message, 'error');
      }
    } catch (e) {
      showToast('添加失败: ' + e, 'error');
    }
  });

  // Confirm Batch Import
  document.getElementById('btn-confirm-import').addEventListener('click', async () => {
    const text = document.getElementById('import-text-area').value.trim();
    if (!text) {
      showToast('请输入导入文本', 'error');
      return;
    }
    try {
      const res = await fetch('/api/users/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, mode: 'append' })
      });
      const json = await res.json();
      if (json.code === 200) {
        showToast(json.message, 'success');
        closeModal('modal-import-users');
        document.getElementById('import-text-area').value = '';
        fetchUsers();
      } else {
        showToast(json.message, 'error');
      }
    } catch (e) {
      showToast('导入失败: ' + e, 'error');
    }
  });
}

// Config Center
async function fetchConfig() {
  try {
    const res = await fetch('/api/config');
    const json = await res.json();
    if (json.code === 200) {
      state.currentConfig = json.parsed;
      state.rawConfigText = json.raw;
      populateConfigForm(json.parsed);
      document.getElementById('raw-json-editor').value = json.raw;
    }
  } catch (err) {
    console.error('Failed to fetch config:', err);
  }
}

function getModeDisplayName(mode) {
  const map = {
    csv: 'CSV 表格',
    json: 'JSON 数据',
    sqlite: 'SQLite 数据库',
    mysql: 'MySQL 关系数据库',
    mongo: 'MongoDB 文档数据库',
    post: 'HTTP POST Webhook',
    markdown: 'Markdown 归档'
  };
  return map[mode] || mode;
}

function updateFormatCardVisual(mode, isEnabled) {
  const card = document.getElementById('card-cfg-' + mode);
  const badge = document.getElementById('badge-status-' + mode);
  if (card) {
    if (isEnabled) {
      card.classList.add('is-enabled');
      card.classList.remove('is-disabled');
    } else {
      card.classList.add('is-disabled');
      card.classList.remove('is-enabled');
    }
  }
  if (badge) {
    if (isEnabled) {
      badge.className = 'badge-tag badge-tag-enabled';
      badge.textContent = '● 已开启';
    } else {
      badge.className = 'badge-tag badge-tag-disabled';
      badge.textContent = '○ 未开启';
    }
  }
}

function validateFormatConfig(mode) {
  if (mode === 'mysql') {
    const host = document.getElementById('cfg-mysql-host')?.value.trim();
    const port = document.getElementById('cfg-mysql-port')?.value.trim();
    const user = document.getElementById('cfg-mysql-user')?.value.trim();
    const password = document.getElementById('cfg-mysql-password')?.value;

    if (!host) {
      return { valid: false, message: '无法开启 MySQL：主机地址 (host) 不能为空', focusId: 'cfg-mysql-host' };
    }
    if (!port || isNaN(parseInt(port, 10)) || parseInt(port, 10) <= 0) {
      return { valid: false, message: '无法开启 MySQL：端口号 (port) 必须为有效数字（如 3306）', focusId: 'cfg-mysql-port' };
    }
    if (!user) {
      return { valid: false, message: '无法开启 MySQL：用户名 (user) 不能为空', focusId: 'cfg-mysql-user' };
    }
    if (!password) {
      return { valid: false, message: '无法开启 MySQL：数据库密码 (password) 不能为空，请先填写密码', focusId: 'cfg-mysql-password' };
    }
    return { valid: true };
  }

  if (mode === 'mongo') {
    const uri = document.getElementById('cfg-mongo-uri')?.value.trim();
    if (!uri) {
      return { valid: false, message: '无法开启 MongoDB：连接 URI (mongodb_URI) 不能为空', focusId: 'cfg-mongo-uri' };
    }
    if (!uri.startsWith('mongodb://') && !uri.startsWith('mongodb+srv://')) {
      return { valid: false, message: '无法开启 MongoDB：URI 格式不正确，必须以 mongodb:// 或 mongodb+srv:// 开头', focusId: 'cfg-mongo-uri' };
    }
    return { valid: true };
  }

  if (mode === 'sqlite') {
    const path = document.getElementById('cfg-sqlite-path')?.value.trim();
    if (!path) {
      return { valid: false, message: '无法开启 SQLite：数据库文件路径 (sqlite_db_path) 不能为空', focusId: 'cfg-sqlite-path' };
    }
    return { valid: true };
  }

  if (mode === 'post') {
    const url = document.getElementById('cfg-post-url')?.value.trim();
    if (!url) {
      return { valid: false, message: '无法开启 HTTP POST：Webhook 接口 URL 不能为空', focusId: 'cfg-post-url' };
    }
    if (!/^https?:\/\//i.test(url)) {
      return { valid: false, message: '无法开启 HTTP POST：接口 URL 必须以 http:// 或 https:// 开头', focusId: 'cfg-post-url' };
    }
    return { valid: true };
  }

  return { valid: true };
}

function updateWriteModeCardsVisibility() {
  const modes = ['csv', 'json', 'sqlite', 'mysql', 'mongo', 'post', 'markdown'];
  modes.forEach(mode => {
    const sw = document.getElementById('switch-mode-' + mode);
    if (sw) {
      updateFormatCardVisual(mode, sw.checked);
    }
  });
}

function populateConfigForm(cfg) {
  if (!cfg) return;

  // 1. Basic
  document.getElementById('cfg-only-original').checked = (cfg.only_crawl_original === 1);
  document.getElementById('cfg-remove-html').checked = (cfg.remove_html_tag === 1);
  const uidListVal = Array.isArray(cfg.user_id_list) ? cfg.user_id_list.join(', ') : (cfg.user_id_list || 'user_id_list.txt');
  document.getElementById('cfg-user-id-list').value = uidListVal;
  document.getElementById('cfg-output-dir').value = cfg.output_directory || 'weibo_data';
  document.getElementById('cfg-since-date').value = cfg.since_date || '';
  document.getElementById('cfg-end-date').value = cfg.end_date || '';
  document.getElementById('cfg-start-page').value = cfg.start_page || 1;
  document.getElementById('cfg-page-count').value = cfg.page_weibo_count || 20;

  // Schedule / Continuous Monitor
  const schedCfg = cfg.schedule_config || {};
  const cfgSchedEnabled = document.getElementById('cfg-schedule-enabled');
  const cfgSchedInterval = document.getElementById('cfg-schedule-interval');
  const dashSchedEnabled = document.getElementById('dash-schedule-enabled');
  const dashSchedInterval = document.getElementById('dash-schedule-interval');
  const schedIv = schedCfg.interval_minutes !== undefined ? schedCfg.interval_minutes : 30;
  if (cfgSchedEnabled) cfgSchedEnabled.checked = !!schedCfg.enabled;
  if (cfgSchedInterval) cfgSchedInterval.value = String(schedIv);
  if (dashSchedEnabled) dashSchedEnabled.checked = !!schedCfg.enabled;
  if (dashSchedInterval) dashSchedInterval.value = String(schedIv);

  // 2. Cookie
  document.getElementById('cfg-cookie').value = cfg.cookie || '';
  const cookieAuto = cfg.cookie_auto_config || {};
  const autoEnabledEl = document.getElementById('cfg-cookie-auto-enabled');
  const autoExpireEl = document.getElementById('cfg-cookie-auto-expire');
  const autoBeforeStartEl = document.getElementById('cfg-cookie-auto-before-start');
  const autoBrowserEl = document.getElementById('cfg-cookie-auto-browser');
  const autoIntervalEl = document.getElementById('cfg-cookie-auto-interval');
  if (autoEnabledEl) autoEnabledEl.checked = !!cookieAuto.enabled;
  if (autoExpireEl) autoExpireEl.checked = cookieAuto.refresh_on_expire !== false;
  if (autoBeforeStartEl) autoBeforeStartEl.checked = cookieAuto.check_before_start !== false;
  if (autoBrowserEl) autoBrowserEl.value = cookieAuto.browser || 'auto';
  if (autoIntervalEl) {
    const iv = cookieAuto.interval_minutes !== undefined ? cookieAuto.interval_minutes : 360;
    autoIntervalEl.value = String(iv);
  }
  fetchCookieAutoStatus();

  // 3. Media
  document.getElementById('cfg-orig-pic').checked = (cfg.original_pic_download === 1);
  document.getElementById('cfg-retweet-pic').checked = (cfg.retweet_pic_download === 1);
  document.getElementById('cfg-orig-video').checked = (cfg.original_video_download === 1);
  document.getElementById('cfg-retweet-video').checked = (cfg.retweet_video_download === 1);
  document.getElementById('cfg-orig-livephoto').checked = (cfg.original_live_photo_download === 1);
  document.getElementById('cfg-retweet-livephoto').checked = (cfg.retweet_live_photo_download === 1);
  document.getElementById('cfg-comment-pic').checked = (cfg.comment_pic_download === 1);
  document.getElementById('cfg-write-exif').checked = (cfg.write_time_in_exif === 1);
  document.getElementById('cfg-change-file-time').checked = (cfg.change_file_time !== 0);

  // Folder name mapping (download_folder_name)
  const df = cfg.download_folder_name || {};
  document.getElementById('cfg-df-orig-img').value = df.original_image_folder || 'img';
  document.getElementById('cfg-df-retweet-img').value = df.retweet_image_folder || 'img';
  document.getElementById('cfg-df-orig-video').value = df.original_video_folder || 'video';
  document.getElementById('cfg-df-retweet-video').value = df.retweet_video_folder || 'video';
  document.getElementById('cfg-df-orig-livephoto').value = df.original_live_photo_folder || 'live_photo';
  document.getElementById('cfg-df-retweet-livephoto').value = df.retweet_live_photo_folder || 'live_photo';

  // 4. Write mode & outputs
  const writeModes = Array.isArray(cfg.write_mode) ? cfg.write_mode : [];
  ['csv', 'json', 'sqlite', 'mysql', 'mongo', 'post', 'markdown'].forEach(mode => {
    const sw = document.getElementById('switch-mode-' + mode);
    if (sw) {
      sw.checked = writeModes.includes(mode);
      updateFormatCardVisual(mode, sw.checked);
    }
  });
  document.getElementById('cfg-uid-folder').checked = (cfg.user_id_as_folder_name === 1);

  // Database & Output sub-configs
  // MySQL
  const mysql = cfg.mysql_config || {};
  document.getElementById('cfg-mysql-host').value = mysql.host || 'localhost';
  document.getElementById('cfg-mysql-port').value = mysql.port || 3306;
  document.getElementById('cfg-mysql-user').value = mysql.user || 'root';
  document.getElementById('cfg-mysql-password').value = mysql.password || '';
  document.getElementById('cfg-mysql-charset').value = mysql.charset || 'utf8mb4';

  // Mongo
  document.getElementById('cfg-mongo-uri').value = cfg.mongodb_URI || '';

  // SQLite
  document.getElementById('cfg-sqlite-path').value = cfg.sqlite_db_path || 'weibodata.db';
  document.getElementById('cfg-sqlite-binary').checked = (cfg.store_binary_in_sqlite === 1);

  // POST
  const post = cfg.post_config || {};
  document.getElementById('cfg-post-url').value = post.api_url || '';
  document.getElementById('cfg-post-token').value = post.api_token || '';

  // Markdown
  if (cfg.markdown_split_by) document.getElementById('cfg-md-split').value = cfg.markdown_split_by;
  if (cfg.markdown_sort_order) document.getElementById('cfg-md-order').value = cfg.markdown_sort_order;
  if (cfg.markdown_image_order) document.getElementById('cfg-md-img-order').value = cfg.markdown_image_order;
  document.getElementById('cfg-missing-report').checked = (cfg.missing_weibo_report === 1);

  // Markdown preview syntax
  const mdp = cfg.markdown_preview || {};
  document.getElementById('cfg-mdp-orig-img').checked = (mdp.original_image_preview !== 0);
  document.getElementById('cfg-mdp-retweet-img').checked = (mdp.retweet_image_preview !== 0);
  document.getElementById('cfg-mdp-inline-img').checked = (mdp.inline_image_preview !== 0);
  document.getElementById('cfg-mdp-link').checked = (mdp.link_preview === 1);
  document.getElementById('cfg-mdp-orig-video').checked = (mdp.original_video_preview === 1);
  document.getElementById('cfg-mdp-retweet-video').checked = (mdp.retweet_video_preview === 1);
  document.getElementById('cfg-mdp-orig-livephoto').checked = (mdp.original_live_photo_preview === 1);
  document.getElementById('cfg-mdp-retweet-livephoto').checked = (mdp.retweet_live_photo_preview === 1);

  // Markdown relative link directory
  const mfd = cfg.markdown_file_dir || {};
  document.getElementById('cfg-mfd-orig-img').value = mfd.original_image_dir || 'img';
  document.getElementById('cfg-mfd-retweet-img').value = mfd.retweet_image_dir || 'img';
  document.getElementById('cfg-mfd-orig-video').value = mfd.original_video_dir || 'video';
  document.getElementById('cfg-mfd-retweet-video').value = mfd.retweet_video_dir || 'video';
  document.getElementById('cfg-mfd-orig-livephoto').value = mfd.original_live_photo_dir || 'live_photo';
  document.getElementById('cfg-mfd-retweet-livephoto').value = mfd.retweet_live_photo_dir || 'live_photo';

  // 5. Advanced & Interactions
  document.getElementById('cfg-download-comment').checked = (cfg.download_comment === 1);
  document.getElementById('cfg-comment-count').value = cfg.comment_max_download_count || 100;
  document.getElementById('cfg-download-repost').checked = (cfg.download_repost === 1);
  document.getElementById('cfg-repost-count').value = cfg.repost_max_download_count || 100;

  // 6. Anti-Ban Protection
  const ab = cfg.anti_ban_config || {};
  document.getElementById('cfg-ab-enabled').checked = (ab.enabled !== false);
  document.getElementById('cfg-ab-max-weibo').value = ab.max_weibo_per_session !== undefined ? ab.max_weibo_per_session : 500;
  document.getElementById('cfg-ab-batch-size').value = ab.batch_size !== undefined ? ab.batch_size : 50;
  document.getElementById('cfg-ab-batch-delay').value = ab.batch_delay !== undefined ? ab.batch_delay : 30;
  document.getElementById('cfg-ab-delay-min').value = ab.request_delay_min !== undefined ? ab.request_delay_min : 8;
  document.getElementById('cfg-ab-delay-max').value = ab.request_delay_max !== undefined ? ab.request_delay_max : 15;
  document.getElementById('cfg-ab-max-time').value = ab.max_session_time !== undefined ? ab.max_session_time : 600;
  document.getElementById('cfg-ab-max-errors').value = ab.max_api_errors !== undefined ? ab.max_api_errors : 5;
  document.getElementById('cfg-ab-rest-time').value = ab.rest_time_min !== undefined ? ab.rest_time_min : 180;
  document.getElementById('cfg-ab-rest-prob').value = ab.random_rest_probability !== undefined ? ab.random_rest_probability : 0.01;

  // Update card visibility
  updateWriteModeCardsVisibility();
}

function collectConfigForm() {
  const cfg = state.currentConfig ? { ...state.currentConfig } : {};

  // 1. Basic
  cfg.only_crawl_original = document.getElementById('cfg-only-original').checked ? 1 : 0;
  cfg.remove_html_tag = document.getElementById('cfg-remove-html').checked ? 1 : 0;
  const uidRaw = document.getElementById('cfg-user-id-list').value.trim();
  if (uidRaw.includes(',') || uidRaw.includes('\n')) {
    cfg.user_id_list = uidRaw.split(/[\s,]+/).filter(Boolean);
  } else {
    cfg.user_id_list = uidRaw || 'user_id_list.txt';
  }
  cfg.output_directory = document.getElementById('cfg-output-dir').value.trim() || 'weibo_data';

  const sinceVal = document.getElementById('cfg-since-date').value.trim();
  cfg.since_date = /^\d+$/.test(sinceVal) ? parseInt(sinceVal, 10) : sinceVal;

  cfg.end_date = document.getElementById('cfg-end-date').value.trim();
  cfg.start_page = parseInt(document.getElementById('cfg-start-page').value, 10) || 1;
  cfg.page_weibo_count = parseInt(document.getElementById('cfg-page-count').value, 10) || 20;

  // Schedule / Continuous Monitor
  const prevSched = (state.currentConfig && state.currentConfig.schedule_config) || {};
  const schedIvRaw = parseInt(document.getElementById('cfg-schedule-interval')?.value || '30', 10);
  cfg.schedule_config = {
    ...prevSched,
    enabled: !!document.getElementById('cfg-schedule-enabled')?.checked,
    interval_minutes: isNaN(schedIvRaw) ? 30 : schedIvRaw
  };

  // 2. Cookie
  cfg.cookie = document.getElementById('cfg-cookie').value.trim();
  const prevCookieAuto = (state.currentConfig && state.currentConfig.cookie_auto_config) || {};
  const intervalRaw = parseInt(document.getElementById('cfg-cookie-auto-interval')?.value || '360', 10);
  cfg.cookie_auto_config = {
    ...prevCookieAuto,
    enabled: !!document.getElementById('cfg-cookie-auto-enabled')?.checked,
    refresh_on_expire: document.getElementById('cfg-cookie-auto-expire') ? document.getElementById('cfg-cookie-auto-expire').checked : true,
    check_before_start: document.getElementById('cfg-cookie-auto-before-start') ? document.getElementById('cfg-cookie-auto-before-start').checked : true,
    browser: document.getElementById('cfg-cookie-auto-browser')?.value || 'auto',
    interval_minutes: isNaN(intervalRaw) ? 360 : intervalRaw
  };

  // 3. Media
  cfg.original_pic_download = document.getElementById('cfg-orig-pic').checked ? 1 : 0;
  cfg.retweet_pic_download = document.getElementById('cfg-retweet-pic').checked ? 1 : 0;
  cfg.original_video_download = document.getElementById('cfg-orig-video').checked ? 1 : 0;
  cfg.retweet_video_download = document.getElementById('cfg-retweet-video').checked ? 1 : 0;
  cfg.original_live_photo_download = document.getElementById('cfg-orig-livephoto').checked ? 1 : 0;
  cfg.retweet_live_photo_download = document.getElementById('cfg-retweet-livephoto').checked ? 1 : 0;
  cfg.comment_pic_download = document.getElementById('cfg-comment-pic').checked ? 1 : 0;
  cfg.write_time_in_exif = document.getElementById('cfg-write-exif').checked ? 1 : 0;
  cfg.change_file_time = document.getElementById('cfg-change-file-time').checked ? 1 : 0;

  cfg.download_folder_name = {
    original_image_folder: document.getElementById('cfg-df-orig-img').value.trim() || 'img',
    retweet_image_folder: document.getElementById('cfg-df-retweet-img').value.trim() || 'img',
    original_video_folder: document.getElementById('cfg-df-orig-video').value.trim() || 'video',
    retweet_video_folder: document.getElementById('cfg-df-retweet-video').value.trim() || 'video',
    original_live_photo_folder: document.getElementById('cfg-df-orig-livephoto').value.trim() || 'live_photo',
    retweet_live_photo_folder: document.getElementById('cfg-df-retweet-livephoto').value.trim() || 'live_photo'
  };

  // 4. Write mode & Outputs
  const modes = [];
  ['csv', 'json', 'sqlite', 'mysql', 'mongo', 'post', 'markdown'].forEach(mode => {
    const sw = document.getElementById('switch-mode-' + mode);
    if (sw && sw.checked) {
      modes.push(mode);
    }
  });
  cfg.write_mode = modes;
  cfg.user_id_as_folder_name = document.getElementById('cfg-uid-folder').checked ? 1 : 0;

  // MySQL
  cfg.mysql_config = {
    host: document.getElementById('cfg-mysql-host').value.trim() || 'localhost',
    port: parseInt(document.getElementById('cfg-mysql-port').value, 10) || 3306,
    user: document.getElementById('cfg-mysql-user').value.trim() || 'root',
    password: document.getElementById('cfg-mysql-password').value,
    charset: document.getElementById('cfg-mysql-charset').value.trim() || 'utf8mb4'
  };

  // Mongo
  cfg.mongodb_URI = document.getElementById('cfg-mongo-uri').value.trim();

  // SQLite
  cfg.sqlite_db_path = document.getElementById('cfg-sqlite-path').value.trim() || 'weibodata.db';
  cfg.store_binary_in_sqlite = document.getElementById('cfg-sqlite-binary').checked ? 1 : 0;

  // POST
  cfg.post_config = {
    api_url: document.getElementById('cfg-post-url').value.trim(),
    api_token: document.getElementById('cfg-post-token').value.trim()
  };

  // Markdown
  cfg.markdown_split_by = document.getElementById('cfg-md-split').value;
  cfg.markdown_sort_order = document.getElementById('cfg-md-order').value;
  cfg.markdown_image_order = document.getElementById('cfg-md-img-order').value;
  cfg.missing_weibo_report = document.getElementById('cfg-missing-report').checked ? 1 : 0;

  cfg.markdown_preview = {
    link_preview: document.getElementById('cfg-mdp-link').checked ? 1 : 0,
    original_video_preview: document.getElementById('cfg-mdp-orig-video').checked ? 1 : 0,
    retweet_video_preview: document.getElementById('cfg-mdp-retweet-video').checked ? 1 : 0,
    original_image_preview: document.getElementById('cfg-mdp-orig-img').checked ? 1 : 0,
    retweet_image_preview: document.getElementById('cfg-mdp-retweet-img').checked ? 1 : 0,
    original_live_photo_preview: document.getElementById('cfg-mdp-orig-livephoto').checked ? 1 : 0,
    retweet_live_photo_preview: document.getElementById('cfg-mdp-retweet-livephoto').checked ? 1 : 0,
    inline_image_preview: document.getElementById('cfg-mdp-inline-img').checked ? 1 : 0
  };

  cfg.markdown_file_dir = {
    original_image_dir: document.getElementById('cfg-mfd-orig-img').value.trim() || 'img',
    retweet_image_dir: document.getElementById('cfg-mfd-retweet-img').value.trim() || 'img',
    original_video_dir: document.getElementById('cfg-mfd-orig-video').value.trim() || 'video',
    retweet_video_dir: document.getElementById('cfg-mfd-retweet-video').value.trim() || 'video',
    original_live_photo_dir: document.getElementById('cfg-mfd-orig-livephoto').value.trim() || 'live_photo',
    retweet_live_photo_dir: document.getElementById('cfg-mfd-retweet-livephoto').value.trim() || 'live_photo'
  };

  // 5. Advanced & Interactions
  cfg.download_comment = document.getElementById('cfg-download-comment').checked ? 1 : 0;
  cfg.comment_max_download_count = parseInt(document.getElementById('cfg-comment-count').value, 10) || 100;
  cfg.download_repost = document.getElementById('cfg-download-repost').checked ? 1 : 0;
  cfg.repost_max_download_count = parseInt(document.getElementById('cfg-repost-count').value, 10) || 100;

  // 6. Anti-Ban Protection
  const prevAb = (state.currentConfig && state.currentConfig.anti_ban_config) || {};
  cfg.anti_ban_config = {
    ...prevAb,
    enabled: document.getElementById('cfg-ab-enabled').checked,
    max_weibo_per_session: parseInt(document.getElementById('cfg-ab-max-weibo').value, 10) || 500,
    batch_size: parseInt(document.getElementById('cfg-ab-batch-size').value, 10) || 50,
    batch_delay: parseInt(document.getElementById('cfg-ab-batch-delay').value, 10) || 30,
    request_delay_min: parseInt(document.getElementById('cfg-ab-delay-min').value, 10) || 8,
    request_delay_max: parseInt(document.getElementById('cfg-ab-delay-max').value, 10) || 15,
    max_session_time: parseInt(document.getElementById('cfg-ab-max-time').value, 10) || 600,
    max_api_errors: parseInt(document.getElementById('cfg-ab-max-errors').value, 10) || 5,
    rest_time_min: parseInt(document.getElementById('cfg-ab-rest-time').value, 10) || 180,
    random_rest_probability: parseFloat(document.getElementById('cfg-ab-rest-prob').value) || 0.01
  };

  return cfg;
}

function initConfigCenter() {
  // Subtabs
  const subnavBtns = document.querySelectorAll('.settings-tab-btn');
  const subnavSections = document.querySelectorAll('.settings-group-section');

  subnavBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      subnavBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      const targetId = btn.getAttribute('data-subtab');
      subnavSections.forEach(sec => sec.classList.remove('active'));
      const activeSec = document.getElementById(targetId);
      if (activeSec) activeSec.classList.add('active');
    });
  });

  // Switch between Visual Form and Raw JSON
  const toggleBtn = document.getElementById('btn-toggle-config-mode');
  const formBox = document.getElementById('config-form-container');
  const jsonBox = document.getElementById('config-json-editor-container');

  toggleBtn.addEventListener('click', () => {
    if (state.configMode === 'form') {
      // Sync form into json
      const current = collectConfigForm();
      document.getElementById('raw-json-editor').value = JSON.stringify(current, null, 4);
      formBox.style.display = 'none';
      jsonBox.style.display = 'block';
      toggleBtn.textContent = '📋 切换为可视化表单';
      state.configMode = 'json';
    } else {
      // Parse json into form
      try {
        const val = document.getElementById('raw-json-editor').value;
        const parsed = JSON.parse(val);
        state.currentConfig = parsed;
        populateConfigForm(parsed);
      } catch (e) {
        showToast('JSON 格式有误，无法同步到表单视图，请先修正', 'error');
        return;
      }
      formBox.style.display = 'flex';
      jsonBox.style.display = 'none';
      toggleBtn.textContent = '📝 切换为 JSON 源码视图';
      state.configMode = 'form';
    }
  });

  // Save config
  async function handleSaveConfig() {
    let payload = {};
    if (state.configMode === 'form' || state.currentTab === 'output') {
      const collected = collectConfigForm();
      // 校验所有已开启的输出格式配置项是否完整
      for (const mode of collected.write_mode) {
        const check = validateFormatConfig(mode);
        if (!check.valid) {
          showToast(`保存受阻：已开启的 ${getModeDisplayName(mode)} 配置未完善（${check.message}）`, 'error');
          if (check.focusId) {
            const input = document.getElementById(check.focusId);
            if (input) {
              input.focus();
              input.classList.add('input-error-pulse');
              setTimeout(() => input.classList.remove('input-error-pulse'), 1500);
            }
          }
          return;
        }
      }
      payload.parsed = collected;
    } else {
      payload.raw = document.getElementById('raw-json-editor').value;
    }

    try {
      const res = await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const json = await res.json();
      if (json.code === 200) {
        showToast(json.message, 'success');
        fetchConfig();
      } else {
        showToast(json.message, 'error');
      }
    } catch (e) {
      showToast('保存配置出错: ' + e, 'error');
    }
  }

  ['btn-save-config', 'btn-save-output-config', 'btn-save-output-config-bottom'].forEach(btnId => {
    const btn = document.getElementById(btnId);
    if (btn) btn.addEventListener('click', handleSaveConfig);
  });

  // Listen to format toggle switches and validate before enabling
  document.querySelectorAll('.cfg-mode-switch').forEach(sw => {
    sw.addEventListener('change', () => {
      const mode = sw.getAttribute('data-mode');
      if (sw.checked) {
        const check = validateFormatConfig(mode);
        if (!check.valid) {
          // 校验不通过：阻止开启并提示具体缺失项
          sw.checked = false;
          updateFormatCardVisual(mode, false);
          showToast(check.message, 'error');
          if (check.focusId) {
            const input = document.getElementById(check.focusId);
            if (input) {
              input.focus();
              input.classList.add('input-error-pulse');
              setTimeout(() => input.classList.remove('input-error-pulse'), 1500);
            }
          }
          return;
        }
        updateFormatCardVisual(mode, true);
        showToast(`已开启 ${getModeDisplayName(mode)} 输出`, 'success');
      } else {
        updateFormatCardVisual(mode, false);
      }
    });
  });

  // Toggle MySQL Password visibility
  const togglePwdBtn = document.getElementById('btn-toggle-mysql-pwd');
  if (togglePwdBtn) {
    togglePwdBtn.addEventListener('click', () => {
      const pwdInput = document.getElementById('cfg-mysql-password');
      if (pwdInput.type === 'password') {
        pwdInput.type = 'text';
        togglePwdBtn.textContent = '🔒';
      } else {
        pwdInput.type = 'password';
        togglePwdBtn.textContent = '👁️';
      }
    });
  }

  // Import Cookie from Browser in settings
  const settingsImportBtn = document.getElementById('btn-settings-import-browser');
  if (settingsImportBtn) {
    settingsImportBtn.addEventListener('click', () => {
      importCookieFromBrowser({
        browserSelectId: 'select-settings-browser',
        statusDivId: 'settings-browser-import-status',
        targetInputId: 'cfg-cookie',
        onFinish: (data) => {
          const resDiv = document.getElementById('settings-cookie-test-result');
          if (resDiv && data.valid) {
            resDiv.innerHTML = `<span style="color: var(--accent-emerald);">✅ ${data.message}</span>`;
          }
        }
      });
    });
  }

  // Test Cookie in settings
  document.getElementById('btn-check-cookie-settings').addEventListener('click', async () => {
    const cookie = document.getElementById('cfg-cookie').value.trim();
    const resultDiv = document.getElementById('settings-cookie-test-result');
    resultDiv.innerHTML = '正在测试 Cookie...';
    try {
      const res = await fetch('/api/cookie/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cookie })
      });
      const json = await res.json();
      if (json.valid) {
        resultDiv.innerHTML = `<span style="color: var(--accent-emerald);">✅ ${json.message}</span>`;
      } else {
        resultDiv.innerHTML = `<span style="color: var(--accent-rose);">❌ ${json.message}</span>`;
      }
    } catch (e) {
      resultDiv.innerHTML = `<span style="color: var(--accent-rose);">连接失败: ${e}</span>`;
    }
  });

  // -----------------------------------------------------------
  // Connectivity Tests for MySQL, MongoDB, and Webhook
  // -----------------------------------------------------------
  // 1. MySQL Test
  const btnTestMysql = document.getElementById('btn-test-mysql');
  if (btnTestMysql) {
    btnTestMysql.addEventListener('click', async () => {
      const host = document.getElementById('cfg-mysql-host').value.trim();
      const port = parseInt(document.getElementById('cfg-mysql-port').value.trim()) || 3306;
      const user = document.getElementById('cfg-mysql-user').value.trim();
      const password = document.getElementById('cfg-mysql-password').value;
      const charset = document.getElementById('cfg-mysql-charset').value.trim() || 'utf8mb4';
      const resultDiv = document.getElementById('test-result-mysql');

      if (!host) {
        showToast('请先填写 MySQL 主机地址', 'error');
        document.getElementById('cfg-mysql-host').focus();
        return;
      }
      if (!user) {
        showToast('请先填写 MySQL 用户名', 'error');
        document.getElementById('cfg-mysql-user').focus();
        return;
      }

      btnTestMysql.disabled = true;
      btnTestMysql.innerHTML = '<span>⏳ 正在连接测试...</span>';
      resultDiv.innerHTML = '<span style="color: var(--text-dim);">正在尝试连接 MySQL 数据库...</span>';

      try {
        const res = await fetch('/api/test/mysql', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ host, port, user, password, charset })
        });
        const json = await res.json();
        if (json.valid) {
          resultDiv.innerHTML = `<span style="color: var(--accent-emerald); font-weight: 500;">✅ ${json.message}</span>`;
          showToast('MySQL 连通性测试通过', 'success');
        } else {
          resultDiv.innerHTML = `<span style="color: var(--accent-rose); font-weight: 500;">❌ ${json.message}</span>`;
          showToast(json.message, 'error');
        }
      } catch (err) {
        resultDiv.innerHTML = `<span style="color: var(--accent-rose);">❌ 测试请求异常: ${err}</span>`;
      } finally {
        btnTestMysql.disabled = false;
        btnTestMysql.innerHTML = '<span>⚡ 测试 MySQL 连通性</span>';
      }
    });
  }

  // 2. MongoDB Test
  const btnTestMongo = document.getElementById('btn-test-mongo');
  if (btnTestMongo) {
    btnTestMongo.addEventListener('click', async () => {
      const uri = document.getElementById('cfg-mongo-uri').value.trim();
      const resultDiv = document.getElementById('test-result-mongo');

      if (!uri) {
        showToast('请先填写 MongoDB 连接 URI', 'error');
        document.getElementById('cfg-mongo-uri').focus();
        return;
      }

      btnTestMongo.disabled = true;
      btnTestMongo.innerHTML = '<span>⏳ 正在连接测试...</span>';
      resultDiv.innerHTML = '<span style="color: var(--text-dim);">正在尝试连接 MongoDB 数据库...</span>';

      try {
        const res = await fetch('/api/test/mongodb', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ uri })
        });
        const json = await res.json();
        if (json.valid) {
          resultDiv.innerHTML = `<span style="color: var(--accent-emerald); font-weight: 500;">✅ ${json.message}</span>`;
          showToast('MongoDB 连通性测试通过', 'success');
        } else {
          resultDiv.innerHTML = `<span style="color: var(--accent-rose); font-weight: 500;">❌ ${json.message}</span>`;
          showToast(json.message, 'error');
        }
      } catch (err) {
        resultDiv.innerHTML = `<span style="color: var(--accent-rose);">❌ 测试请求异常: ${err}</span>`;
      } finally {
        btnTestMongo.disabled = false;
        btnTestMongo.innerHTML = '<span>⚡ 测试 MongoDB 连通性</span>';
      }
    });
  }

  // 3. Webhook (HTTP POST) Test
  const btnTestPost = document.getElementById('btn-test-post');
  if (btnTestPost) {
    btnTestPost.addEventListener('click', async () => {
      const url = document.getElementById('cfg-post-url').value.trim();
      const token = document.getElementById('cfg-post-token').value.trim();
      const resultDiv = document.getElementById('test-result-post');

      if (!url) {
        showToast('请先填写 Webhook 接收接口 URL', 'error');
        document.getElementById('cfg-post-url').focus();
        return;
      }

      btnTestPost.disabled = true;
      btnTestPost.innerHTML = '<span>⏳ 正在发送请求...</span>';
      resultDiv.innerHTML = '<span style="color: var(--text-dim);">正在向 Webhook 地址发送检测请求...</span>';

      try {
        const res = await fetch('/api/test/webhook', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url, token })
        });
        const json = await res.json();
        if (json.valid) {
          resultDiv.innerHTML = `<span style="color: var(--accent-emerald); font-weight: 500;">✅ ${json.message}</span>`;
          showToast('Webhook 连通性测试成功', 'success');
        } else {
          resultDiv.innerHTML = `<span style="color: var(--accent-rose); font-weight: 500;">❌ ${json.message}</span>`;
          showToast(json.message, 'error');
        }
      } catch (err) {
        resultDiv.innerHTML = `<span style="color: var(--accent-rose);">❌ 测试请求异常: ${err}</span>`;
      } finally {
        btnTestPost.disabled = false;
        btnTestPost.innerHTML = '<span>⚡ 测试 Webhook 连通性</span>';
      }
    });
  }
}

// Live Log Streamer
async function fetchLogs() {
  try {
    const level = state.logFilterLevel;
    const kw = state.logFilterKeyword;
    const url = `/api/logs?limit=300&level=${encodeURIComponent(level)}&keyword=${encodeURIComponent(kw)}`;
    const res = await fetch(url);
    const json = await res.json();
    if (json.code === 200) {
      renderLogs(json.logs);
    }
  } catch (e) {
    console.error('Fetch logs error:', e);
  }
}

function renderLogs(logs) {
  const screen = document.getElementById('log-screen-body');
  if (!logs || logs.length === 0) {
    screen.innerHTML = '<div style="color: var(--text-dim); text-align: center; padding-top: 40px;">暂无日志输出</div>';
    return;
  }

  screen.innerHTML = logs.map(line => {
    let levelBadge = '';
    let lineClass = '';

    if (line.includes('ERROR') || line.includes('error') || line.includes('失败')) {
      levelBadge = '<span class="log-level-badge level-error">ERROR</span>';
    } else if (line.includes('WARNING') || line.includes('warn') || line.includes('警告')) {
      levelBadge = '<span class="log-level-badge level-warn">WARN</span>';
    } else if (line.includes('INFO')) {
      levelBadge = '<span class="log-level-badge level-info">INFO</span>';
    }

    return `
      <div class="log-line">
        ${levelBadge}
        <span>${escapeHtml(line)}</span>
      </div>
    `;
  }).join('');

  if (state.autoScroll) {
    screen.scrollTop = screen.scrollHeight;
  }
}

function initLogStreamer() {
  document.getElementById('auto-scroll-toggle').addEventListener('change', (e) => {
    state.autoScroll = e.target.checked;
  });

  document.getElementById('log-level-select').addEventListener('change', (e) => {
    state.logFilterLevel = e.target.value;
    fetchLogs();
  });

  document.getElementById('log-search-input').addEventListener('input', (e) => {
    state.logFilterKeyword = e.target.value.trim();
    fetchLogs();
  });

  document.getElementById('btn-clear-logs').addEventListener('click', async () => {
    try {
      await fetch('/api/logs/clear', { method: 'POST' });
      document.getElementById('log-screen-body').innerHTML = '';
      showToast('日志已清空', 'info');
    } catch (e) {
      showToast('清空失败: ' + e, 'error');
    }
  });
}

// Data Explorer
async function fetchData() {
  const userSelect = document.getElementById('data-filter-user');
  const userId = userSelect ? userSelect.value.trim() : '';

  const startInput = document.getElementById('data-filter-start-date');
  const startDate = startInput ? startInput.value.trim() : '';

  const endInput = document.getElementById('data-filter-end-date');
  const endDate = endInput ? endInput.value.trim() : '';

  const kwInput = document.getElementById('data-search-keyword');
  const kw = kwInput ? kwInput.value.trim() : '';

  let url = `/api/data/weibos?page=${state.dataPage}&page_size=${state.dataPageSize}`;
  if (userId) url += `&user_id=${encodeURIComponent(userId)}`;
  if (startDate) url += `&start_date=${encodeURIComponent(startDate)}`;
  if (endDate) url += `&end_date=${encodeURIComponent(endDate)}`;
  if (kw) url += `&keyword=${encodeURIComponent(kw)}`;

  try {
    const res = await fetch(url);
    const json = await res.json();
    if (json.code === 200) {
      if (json.data && Array.isArray(json.data.available_users)) {
        populateUserFilterDropdown(json.data.available_users);
      }
      renderDataTable(json.data);
    }
  } catch (e) {
    console.error('Fetch data error:', e);
  }
}

function populateUserFilterDropdown(dbUsers = []) {
  const select = document.getElementById('data-filter-user');
  if (!select) return;

  const currentVal = select.value;
  const userMap = new Map();

  // 1. Add users found in SQLite database
  if (Array.isArray(dbUsers)) {
    dbUsers.forEach(u => {
      if (u.user_id) {
        userMap.set(String(u.user_id), u.screen_name || u.user_id);
      }
    });
  }

  // 2. Also merge configured target users
  if (Array.isArray(state.users)) {
    state.users.forEach(u => {
      if (u.id && !userMap.has(String(u.id))) {
        userMap.set(String(u.id), u.screen_name || u.id);
      }
    });
  }

  // Build options
  let optionsHtml = '<option value="">全部博主</option>';
  userMap.forEach((name, uid) => {
    const displayName = (name && name !== uid) ? `${name} (${uid})` : uid;
    optionsHtml += `<option value="${escapeHtml(uid)}">${escapeHtml(displayName)}</option>`;
  });

  select.innerHTML = optionsHtml;
  if (currentVal && userMap.has(currentVal)) {
    select.value = currentVal;
  }
}

function buildPageList(current, total, siblingCount = 1) {
  /** 生成页码序列：首页、末页始终保留，中间按当前页两侧展开，缺口用 null 表示省略号。 */
  const totalPages = Math.max(1, total | 0);
  const page = Math.min(Math.max(1, current | 0), totalPages);
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages = new Set([1, totalPages, page]);
  for (let i = 1; i <= siblingCount; i++) {
    if (page - i > 1) pages.add(page - i);
    if (page + i < totalPages) pages.add(page + i);
  }
  // 靠近边界时多展开几页，避免出现「1 … 3 4 5」这种尴尬空档
  if (page <= siblingCount + 2) {
    for (let i = 2; i <= Math.min(totalPages - 1, siblingCount * 2 + 3); i++) pages.add(i);
  }
  if (page >= totalPages - siblingCount - 1) {
    for (let i = Math.max(2, totalPages - siblingCount * 2 - 2); i < totalPages; i++) pages.add(i);
  }
  const sorted = Array.from(pages).sort((a, b) => a - b);
  const result = [];
  let prev = 0;
  for (const p of sorted) {
    if (prev && p - prev > 1) result.push(null);
    result.push(p);
    prev = p;
  }
  return result;
}

function ensureDataPageNumbers() {
  let pageNumbers = document.getElementById('data-page-numbers');
  if (pageNumbers) return pageNumbers;
  const indicator = document.getElementById('data-page-indicator');
  const btnPrev = document.getElementById('btn-data-prev');
  const host = indicator?.parentElement || btnPrev?.parentElement;
  if (!host) return null;
  host.classList.add('data-pagination');
  pageNumbers = document.createElement('div');
  pageNumbers.id = 'data-page-numbers';
  pageNumbers.className = 'data-page-numbers';
  pageNumbers.setAttribute('aria-label', '页码');
  if (indicator) {
    host.insertBefore(pageNumbers, indicator);
  } else if (btnPrev && btnPrev.nextSibling) {
    host.insertBefore(pageNumbers, btnPrev.nextSibling);
  } else {
    host.appendChild(pageNumbers);
  }
  return pageNumbers;
}

function renderDataPagination(page, totalPages) {
  const pageIndicator = document.getElementById('data-page-indicator');
  const pageNumbers = ensureDataPageNumbers();
  const btnPrev = document.getElementById('btn-data-prev');
  const btnNext = document.getElementById('btn-data-next');
  const safeTotal = Math.max(1, totalPages | 0);
  const safePage = Math.min(Math.max(1, page | 0), safeTotal);

  if (pageIndicator) {
    pageIndicator.classList.add('data-page-indicator');
    pageIndicator.textContent = `第 ${safePage} 页 / 共 ${safeTotal} 页`;
  }
  if (btnPrev) btnPrev.disabled = safePage <= 1;
  if (btnNext) btnNext.disabled = safePage >= safeTotal;

  if (!pageNumbers) return;
  pageNumbers.innerHTML = buildPageList(safePage, safeTotal).map((item) => {
    if (item == null) {
      return '<span class="data-page-ellipsis" aria-hidden="true">…</span>';
    }
    const active = item === safePage ? ' is-active' : '';
    const aria = item === safePage ? ' aria-current="page"' : '';
    return `<button type="button" class="data-page-btn${active}" data-page="${item}"${aria}${item === safePage ? ' disabled' : ''}>${item}</button>`;
  }).join('');
}

function goToDataPage(page) {
  const next = Math.max(1, page | 0);
  if (next === state.dataPage) return;
  state.dataPage = next;
  fetchData();
}

function renderDataTable(data) {
  const tbody = document.getElementById('data-tbody');
  const totalLabel = document.getElementById('data-total-label');

  if (!data || !data.exists || !data.items || data.items.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: var(--text-dim); padding: 40px;">暂无匹配的微博数据（请检查筛选条件，或在配置中开启 sqlite 输出并执行过爬取）</td></tr>';
    totalLabel.textContent = '共 0 条数据';
    state.dataPage = 1;
    renderDataPagination(1, 1);
    return;
  }

  totalLabel.textContent = `共 ${data.total} 条数据`;
  const totalPages = Math.max(1, Math.ceil((data.total || 0) / (data.page_size || state.dataPageSize || 10)));
  const currentPage = Math.min(Math.max(1, data.page || state.dataPage || 1), totalPages);
  state.dataPage = currentPage;
  renderDataPagination(currentPage, totalPages);

  tbody.innerHTML = data.items.map(item => {
    const link = item.bid ? `https://m.weibo.cn/status/${item.bid}` : `https://m.weibo.cn/detail/${item.id}`;
    return `
      <tr>
        <td><strong>${escapeHtml(item.screen_name || item.user_id)}</strong></td>
        <td>
          <div style="max-height: 80px; overflow-y: auto; font-size: 0.88rem; line-height: 1.5;">
            ${escapeHtml(item.text || '')}
          </div>
        </td>
        <td><span style="font-size: 0.8rem; color: var(--text-dim); white-space: nowrap;">${escapeHtml(item.created_at || '')}</span></td>
        <td>
          <span style="font-size: 0.82rem; color: var(--text-muted); white-space: nowrap;">
            👍 ${item.attitudes_count || 0} &nbsp;|&nbsp; 💬 ${item.comments_count || 0} &nbsp;|&nbsp; 🔁 ${item.reposts_count || 0}
          </span>
        </td>
        <td style="text-align: right;">
          <a href="${link}" target="_blank" class="btn btn-secondary btn-sm" title="跳转微博原文">查看</a>
        </td>
      </tr>
    `;
  }).join('');
}

function initDataExplorer() {
  const btnSearch = document.getElementById('btn-search-data');
  const btnReset = document.getElementById('btn-reset-data');
  const kwInput = document.getElementById('data-search-keyword');
  const userSelect = document.getElementById('data-filter-user');
  const startInput = document.getElementById('data-filter-start-date');
  const endInput = document.getElementById('data-filter-end-date');

  // Trigger search on button click
  if (btnSearch) {
    btnSearch.addEventListener('click', () => {
      state.dataPage = 1;
      fetchData();
    });
  }

  // Trigger search on reset
  if (btnReset) {
    btnReset.addEventListener('click', () => {
      if (userSelect) userSelect.value = '';
      if (startInput) startInput.value = '';
      if (endInput) endInput.value = '';
      if (kwInput) kwInput.value = '';
      state.dataPage = 1;
      fetchData();
    });
  }

  // Auto trigger on dropdown / date change
  if (userSelect) {
    userSelect.addEventListener('change', () => {
      state.dataPage = 1;
      fetchData();
    });
  }

  if (startInput) {
    startInput.addEventListener('change', () => {
      state.dataPage = 1;
      fetchData();
    });
  }

  if (endInput) {
    endInput.addEventListener('change', () => {
      state.dataPage = 1;
      fetchData();
    });
  }

  // Trigger search on Enter in keyword input
  if (kwInput) {
    kwInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        state.dataPage = 1;
        fetchData();
      }
    });
  }

  // Pagination
  document.getElementById('btn-data-prev').addEventListener('click', () => {
    goToDataPage(state.dataPage - 1);
  });

  document.getElementById('btn-data-next').addEventListener('click', () => {
    goToDataPage(state.dataPage + 1);
  });

  const pageNumbers = ensureDataPageNumbers();
  if (pageNumbers && !pageNumbers.dataset.bound) {
    pageNumbers.dataset.bound = '1';
    pageNumbers.addEventListener('click', (e) => {
      const btn = e.target.closest('.data-page-btn[data-page]');
      if (!btn || btn.disabled) return;
      goToDataPage(parseInt(btn.dataset.page, 10));
    });
  }
}

// Modal System
function openModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) modal.classList.add('active');
}

function closeModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) modal.classList.remove('active');
}

function initModals() {
  document.getElementById('btn-open-add-user-modal').addEventListener('click', () => {
    openModal('modal-add-user');
  });

  document.getElementById('btn-open-import-modal').addEventListener('click', () => {
    openModal('modal-import-users');
  });

  document.querySelectorAll('.modal-close').forEach(btn => {
    btn.addEventListener('click', () => {
      const modalId = btn.getAttribute('data-modal');
      closeModal(modalId);
    });
  });

  // Click background to close
  document.querySelectorAll('.modal-overlay').forEach(overlay => {
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        overlay.classList.remove('active');
      }
    });
  });
}

// RESTful API Documentation Center
function initApiDocs() {
  const catButtons = document.querySelectorAll('.api-cat-btn');
  const searchInput = document.getElementById('api-search-input');
  const cards = document.querySelectorAll('.api-card');

  function filterCards() {
    const activeBtn = document.querySelector('.api-cat-btn.active');
    const activeCat = activeBtn ? activeBtn.getAttribute('data-cat') : 'all';
    const kw = (searchInput ? searchInput.value : '').trim().toLowerCase();

    cards.forEach(card => {
      const cardCat = card.getAttribute('data-cat');
      const cardSearch = (card.getAttribute('data-search') || '').toLowerCase();
      const matchCat = (activeCat === 'all' || cardCat === activeCat);
      const matchKw = (!kw || cardSearch.includes(kw));

      if (matchCat && matchKw) {
        card.style.display = 'block';
      } else {
        card.style.display = 'none';
      }
    });
  }

  catButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      catButtons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      filterCards();
    });
  });

  if (searchInput) {
    searchInput.addEventListener('input', filterCards);
  }
}

// ==========================================
// Publish & Post Management Center
// ==========================================
function loadPublishView() {
  fetchPublishStatus();
  fetchPublishPosts();
}

function loadFollowingView() {
  fetchFollowingPosts();
  fetchFollowingUsers();
}

async function fetchPublishStatus() {
  const banner = document.getElementById('publish-auth-banner');
  const textEl = document.getElementById('publish-auth-text');
  if (!banner || !textEl) return;
  const nameEl = document.getElementById('publish-account-name');
  const handleEl = document.getElementById('publish-account-handle');
  const avatarEl = document.getElementById('publish-account-avatar');
  const refreshBtn = document.getElementById('btn-publish-refresh-status');
  // Re-checking the account never blanks the account card that is already on screen.
  const keepCurrent = state.publishStatus !== null;
  if (refreshBtn) {
    refreshBtn.disabled = true;
    refreshBtn.classList.add('is-loading');
  }
  banner.setAttribute('aria-busy', 'true');
  if (!keepCurrent) {
    textEl.textContent = '正在检查登录状态…';
    banner.classList.remove('ok', 'err');
  }
  try {
    const res = await fetch('/api/publish/status');
    const json = await res.json();
    if (!res.ok || (json.code !== undefined && json.code !== 200)) throw new Error(json.message || ('HTTP ' + res.status));
    const d = json.data || {};
    state.publishStatus = d;
    banner.classList.remove('ok', 'err');
    if (d.logged_in) {
      banner.classList.add('ok');
      const name = d.screen_name || '已登录账号';
      if (nameEl) nameEl.textContent = name;
      if (handleEl) handleEl.textContent = d.uid ? `@${d.uid}` : '已登录';
      if (avatarEl) avatarEl.textContent = Array.from(name)[0] || '微';
      textEl.textContent = d.has_xsrf ? '已登录，可以发布微博' : '已登录，发布权限待确认';
    } else {
      banner.classList.add('err');
      if (nameEl) nameEl.textContent = '微博账号';
      if (handleEl) handleEl.textContent = '未登录';
      if (avatarEl) avatarEl.textContent = '微';
      textEl.textContent = d.message || '尚未登录，请更新 Cookie';
    }
  } catch (err) {
    if (keepCurrent) {
      showToast('刷新登录状态失败：' + (err.message || '未知错误'), 'error');
    } else {
      banner.classList.add('err');
      if (handleEl) handleEl.textContent = '登录状态未知';
      textEl.textContent = `检查登录状态失败: ${err.message}`;
    }
  } finally {
    banner.setAttribute('aria-busy', 'false');
    if (refreshBtn) {
      refreshBtn.disabled = false;
      refreshBtn.classList.remove('is-loading');
    }
  }
}


function proxyWeiboImageUrl(rawUrl) {
  const url = String(rawUrl || '').trim();
  if (!url) return '';
  if (url.startsWith('blob:') || url.startsWith('data:') || url.startsWith('/api/')) {
    return url;
  }
  const normalized = url.startsWith('//') ? `https:${url}` : url;
  return `/api/publish/image_proxy?url=${encodeURIComponent(normalized)}`;
}

function revokePublishLocalPreviews(pics) {
  (pics || []).forEach(p => {
    if (p && p.local_preview_url && String(p.local_preview_url).startsWith('blob:')) {
      try {
        URL.revokeObjectURL(p.local_preview_url);
      } catch (_) {}
    }
  });
}

function renderPublishPicGrid() {
  const grid = document.getElementById('publish-pic-grid');
  const countEl = document.getElementById('publish-pic-count');
  if (countEl) countEl.textContent = `${state.publishPics.length} / 18`;
  if (!grid) return;

  if (!state.publishPics.length) {
    grid.innerHTML = '';
    return;
  }

  grid.innerHTML = state.publishPics.map((p, idx) => `
    <div class="publish-pic-card">
      <img src="${escapeHtml(p.local_preview_url || proxyWeiboImageUrl(p.preview_url || ''))}" alt="配图 ${idx + 1}">
      <button type="button" class="publish-pic-remove" data-index="${idx}" title="移除图片">✕</button>
    </div>
  `).join('');

  grid.querySelectorAll('.publish-pic-remove').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.getAttribute('data-index'), 10);
      if (!Number.isNaN(idx)) {
        const [removed] = state.publishPics.splice(idx, 1);
        if (removed) revokePublishLocalPreviews([removed]);
        renderPublishPicGrid();
      }
    });
  });
}

async function fetchPublishPosts() {
  const listEl = document.getElementById('publish-posts-list');
  const pageEl = document.getElementById('publish-posts-page');
  const hintEl = document.getElementById('publish-posts-hint');
  if (!listEl) return;

  const source = state.publishPostsSource === 'local' ? 'local' : 'remote';
  const viewKey = source + ':' + state.publishPostsPage;
  // Reloading the list that is already on screen keeps the current cards in place.
  const keepCurrent = listEl.dataset.viewKey === viewKey && listEl.childElementCount > 0;
  const requestId = ++state.publishPostsRequest;
  state.publishPostsLoading = true;
  updatePublishPager();
  if (keepCurrent) {
    setRefreshBusy(listEl, true, true);
  } else {
    delete listEl.dataset.viewKey;
    if (pageEl) pageEl.textContent = '第 ' + state.publishPostsPage + ' 页';
    listEl.innerHTML = renderLoadingSkeleton('publish-feed', '正在加载微博…');
    setRefreshBusy(listEl, true, false);
  }

  try {
    const res = await fetch('/api/publish/posts?source=' + encodeURIComponent(source) + '&page=' + state.publishPostsPage);
    const json = await res.json();
    if (requestId !== state.publishPostsRequest) return;
    if (!res.ok || json.code !== 200) throw new Error(json.message || ('HTTP ' + res.status));
    const d = json.data || {};
    const items = d.items || [];
    if (keepCurrent && source === 'remote' && d.remote_error && !items.length) throw new Error(d.remote_error);
    listEl.dataset.viewKey = viewKey;

    if (hintEl) {
      if (d.remote_error && source === 'remote') {
        hintEl.textContent = '无法加载账号微博，已显示本地记录：' + d.remote_error;
      } else if (source === 'local') {
        hintEl.textContent = '通过本控制台发布或修改的微博';
      } else {
        hintEl.textContent = d.screen_name ? d.screen_name + '的微博' : '当前账号的微博';
      }
    }

    if (!items.length) {
      listEl.innerHTML = '<div class="wb-empty-state">暂无微博记录</div>';
      return;
    }

    const visChoices = [
      { value: 0, label: '公开' },
      { value: 1, label: '仅自己可见' },
      { value: 6, label: '好友圈' },
      { value: 10, label: '粉丝可见' },
      { value: 5, label: '群可见' }
    ];

    listEl.innerHTML = items.map(item => {
      const mid = String(item.mid || '');
      const visVal = Number(item.visible_type ?? 0);
      const visLabel = item.visible_label || visChoices.find(v => v.value === visVal)?.label || String(visVal);
      const isDeleted = !!item.deleted;
      const isScheduled = !!item.scheduled && !item.mblogid;
      const picsHtml = (item.pics && item.pics.length)
        ? `<div class="publish-post-thumbs">${item.pics.slice(0, 9).map(p => {
            const thumbSrc = proxyWeiboImageUrl(p.url || p.preview_url || '');
            const largeHref = proxyWeiboImageUrl(p.large_url || p.url || p.preview_url || '');
            return `<a href="${escapeHtml(largeHref)}" target="_blank" rel="noopener noreferrer"><img src="${escapeHtml(thumbSrc)}" alt="" loading="lazy"></a>`;
          }).join('')}</div>`
        : '';
      const optionsHtml = visChoices.map(v => `<option value="${v.value}"${v.value === visVal ? ' selected' : ''}>${v.label}</option>`).join('');

      return `
        <article class="publish-post-item ${isDeleted ? 'is-deleted' : ''}" data-mid="${escapeHtml(mid)}">
          <div class="publish-post-meta">
            <div class="wb-post-meta">
              <strong>${escapeHtml(d.screen_name || '我的微博')}</strong>
              <span class="visible-badge">${escapeHtml(visLabel)}</span>
              ${isScheduled ? '<span class="visible-badge scheduled">定时</span>' : ''}
              ${isDeleted ? '<span class="visible-badge deleted">已删除</span>' : ''}
              <span class="publish-post-time">${escapeHtml(item.created_at || item.recorded_at || '')}</span>
            </div>
            ${item.url ? `<a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">查看原博 ↗</a>` : ''}
          </div>
          <div class="publish-post-text">${escapeHtml(item.text_raw || '')}</div>
          ${picsHtml}
          <div class="publish-post-actions">
            <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
              <select class="wb-visibility-select post-vis-select" aria-label="可见范围" ${!mid || isDeleted || isScheduled ? 'disabled' : ''}>
                ${optionsHtml}
              </select>
              <button type="button" class="btn btn-secondary btn-sm btn-post-vis" data-mid="${escapeHtml(mid)}" ${!mid || isDeleted || isScheduled ? 'disabled' : ''}>修改可见性</button>
              <button type="button" class="btn btn-secondary btn-sm btn-post-edit" data-mid="${escapeHtml(mid)}" data-content="${escapeHtml(item.text_raw || '')}" data-vis="${visVal}" ${!mid || isDeleted || isScheduled ? 'disabled' : ''}>✏️ 编辑</button>
              <button type="button" class="btn btn-danger btn-sm btn-post-delete" data-mid="${escapeHtml(mid)}" ${!mid || isDeleted ? 'disabled' : ''}>🗑️ 删除</button>
            </div>
          </div>
        </article>
      `;
    }).join('');

    bindPostActionHandlers(listEl);
  } catch (err) {
    if (requestId !== state.publishPostsRequest) return;
    if (keepCurrent) {
      showToast('刷新微博失败：' + (err.message || '未知错误'), 'error');
    } else {
      listEl.innerHTML = '<div class="wb-empty-state">加载微博失败：' + escapeHtml(err.message) + '</div>';
    }
  } finally {
    if (requestId === state.publishPostsRequest) {
      state.publishPostsLoading = false;
      setRefreshBusy(listEl, false);
      updatePublishPager();
    }
  }
}

async function fetchFollowingPosts(options) {
  const listEl = document.getElementById('following-posts-list');
  const pageEl = document.getElementById('following-posts-page');
  const hintEl = document.getElementById('following-posts-hint');
  if (!listEl) return;

  // An explicit refresh reloads page one, but the posts already on screen stay until the new page arrives.
  const refresh = !!(options && options.refresh);
  const targetPage = refresh ? 1 : state.followingPostsPage;
  const cursorIndex = Math.max(0, targetPage - 1);
  const cursor = state.followingCursors[cursorIndex] || '';
  const viewKey = targetPage + ':' + cursor;
  const keepCurrent = listEl.childElementCount > 0 && (refresh || listEl.dataset.viewKey === viewKey);

  const requestId = ++state.followingPostsRequest;
  state.followingPostsLoading = true;
  updateFollowingPager();
  if (keepCurrent) {
    setRefreshBusy(listEl, true, true);
  } else {
    delete listEl.dataset.viewKey;
    if (pageEl) pageEl.textContent = '第 ' + targetPage + ' 页';
    listEl.innerHTML = renderLoadingSkeleton('following-feed', '正在加载关注动态…');
    if (hintEl) hintEl.textContent = '正在读取我关注账号的最新微博…';
    setRefreshBusy(listEl, true, false);
  }

  try {
    let url = '/api/publish/posts?source=following&count=20&page=' + encodeURIComponent(String(targetPage));
    if (cursor) url += '&max_id=' + encodeURIComponent(cursor);
    const res = await fetch(url);
    const json = await res.json().catch(function() { return {}; });
    if (requestId !== state.followingPostsRequest) return;
    if (!res.ok || json.code !== 200) throw new Error(json.message || ('HTTP ' + res.status));
    const d = json.data || {};
    if (d.remote_error) throw new Error(d.remote_error);

    const items = Array.isArray(d.items) ? d.items : [];
    const nextCursor = (d.has_more && d.next_max_id) ? String(d.next_max_id) : '';
    if (refresh) resetFollowingTimeline();
    state.followingExpanded = {};
    state.followingPostsPage = targetPage;
    state.followingNextCursor = nextCursor;
    state.followingHasMore = !!(d.has_more && nextCursor);
    if (hintEl) {
      hintEl.textContent = d.screen_name ? ('关注动态 · 当前账号 ' + d.screen_name) : '我关注账号的最新微博';
    }

    listEl.dataset.viewKey = viewKey;
    if (!items.length) {
      listEl.innerHTML = '<div class="wb-empty-state">暂无关注动态</div>';
      return;
    }
    listEl.innerHTML = items.map(renderFollowingPost).join('');
  } catch (err) {
    if (requestId !== state.followingPostsRequest) return;
    if (keepCurrent) {
      showToast('刷新关注动态失败：' + (err.message || '未知错误'), 'error');
    } else {
      state.followingNextCursor = '';
      state.followingHasMore = false;
      if (hintEl) hintEl.textContent = '无法加载关注动态，请稍后重试';
      listEl.innerHTML = '<div class="wb-empty-state wb-follow-error">加载关注动态失败：' + escapeHtml(err.message || '未知错误') + '</div>';
    }
  } finally {
    if (requestId === state.followingPostsRequest) {
      state.followingPostsLoading = false;
      setRefreshBusy(listEl, false);
      updateFollowingPager();
    }
  }
}


function resetFollowingTimeline() {
  state.followingPostsPage = 1;
  state.followingCursors = [''];
  state.followingNextCursor = '';
  state.followingHasMore = false;
  state.followingExpanded = {};
}

function updateFollowingPager() {
  const prevBtn = document.getElementById('btn-following-prev');
  const nextBtn = document.getElementById('btn-following-next');
  const refreshBtn = document.getElementById('btn-following-refresh');
  const pageEl = document.getElementById('following-posts-page');
  const listEl = document.getElementById('following-posts-list');
  const loading = !!state.followingPostsLoading;
  if (pageEl) pageEl.textContent = '第 ' + state.followingPostsPage + ' 页';
  if (listEl) listEl.setAttribute('aria-busy', loading ? 'true' : 'false');
  if (prevBtn) prevBtn.disabled = loading || state.followingPostsPage <= 1;
  if (nextBtn) nextBtn.disabled = loading || !state.followingHasMore || !state.followingNextCursor;
  if (refreshBtn) {
    refreshBtn.disabled = loading;
    refreshBtn.classList.toggle('is-loading', loading);
  }
}

function updatePublishPager() {
  const prevBtn = document.getElementById('btn-posts-prev');
  const nextBtn = document.getElementById('btn-posts-next');
  const refreshBtn = document.getElementById('btn-posts-refresh');
  const pageEl = document.getElementById('publish-posts-page');
  const listEl = document.getElementById('publish-posts-list');
  const loading = !!state.publishPostsLoading;
  if (pageEl) pageEl.textContent = '第 ' + state.publishPostsPage + ' 页';
  if (listEl) listEl.setAttribute('aria-busy', loading ? 'true' : 'false');
  if (prevBtn) prevBtn.disabled = loading || state.publishPostsPage <= 1;
  if (nextBtn) nextBtn.disabled = loading;
  if (refreshBtn) {
    refreshBtn.disabled = loading;
    refreshBtn.classList.toggle('is-loading', loading);
  }
}

function formatFollowingTime(raw) {
  const value = String(raw || '').trim();
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const now = new Date();
  const diff = now.getTime() - date.getTime();
  if (diff >= 0 && diff < 60000) return '刚刚';
  if (diff >= 0 && diff < 3600000) return Math.floor(diff / 60000) + ' 分钟前';
  if (diff >= 0 && diff < 86400000) return Math.floor(diff / 3600000) + ' 小时前';
  const pad = function(n) { return String(n).padStart(2, '0'); };
  const time = pad(date.getHours()) + ':' + pad(date.getMinutes());
  if (date.getFullYear() === now.getFullYear()) {
    return (date.getMonth() + 1) + '月' + date.getDate() + '日 ' + time;
  }
  return date.getFullYear() + '年' + (date.getMonth() + 1) + '月' + date.getDate() + '日';
}

function renderFollowingAvatar(author) {
  const name = (author && author.screen_name) || '微博用户';
  const avatar = author && author.avatar
    ? '<img class="wb-follow-avatar-img" src="' + escapeHtml(proxyWeiboImageUrl(author.avatar)) + '" alt="" loading="lazy">'
    : escapeHtml(name.slice(0, 1) || '微');
  return '<div class="wb-follow-avatar" aria-hidden="true">' + avatar + '</div>';
}

function renderFollowingBody(mid, text, isLongText) {
  const value = String(text || '');
  if (!value && !isLongText) return '';
  const button = isLongText
    ? '<button type="button" class="wb-follow-expand" data-mid="' + escapeHtml(mid) + '" data-preview="' + escapeHtml(value) + '" aria-expanded="false">展开全文</button>'
    : '';
  return '<div class="wb-follow-body"><div class="wb-follow-text" data-mid="' + escapeHtml(mid) + '">' + escapeHtml(value) + '</div>' + button + '</div>';
}

function renderFollowingPics(pics) {
  if (!Array.isArray(pics) || !pics.length) return '';
  const tiles = pics.slice(0, 9).map(function(p, idx) {
    const thumb = proxyWeiboImageUrl(p.url || p.large_url || '');
    if (!thumb) return '';
    const large = proxyWeiboImageUrl(p.large_url || p.url || '') || thumb;
    return '<a class="wb-follow-media-tile" href="' + escapeHtml(large) + '" target="_blank" rel="noopener noreferrer"><img src="' + escapeHtml(thumb) + '" alt="配图 ' + (idx + 1) + '" loading="lazy"></a>';
  }).filter(Boolean);
  if (!tiles.length) return '';
  return '<div class="wb-follow-pics wb-follow-pics-' + tiles.length + '">' + tiles.join('') + '</div>';
}

function renderFollowingVideo(video) {
  if (!video || (!video.cover && !video.url)) return '';
  const seconds = Math.max(0, Math.floor(Number(video.duration) || 0));
  const duration = seconds ? '<span class="wb-follow-video-duration">' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') + '</span>' : '';
  const cover = video.cover
    ? '<img src="' + escapeHtml(proxyWeiboImageUrl(video.cover)) + '" alt="视频封面" loading="lazy">'
    : '';
  const inner = cover + '<span class="wb-follow-video-play" aria-hidden="true">▶</span>' + duration;
  if (!video.url) return '<div class="wb-follow-video">' + inner + '</div>';
  return '<a class="wb-follow-video" href="' + escapeHtml(video.url) + '" target="_blank" rel="noopener noreferrer" aria-label="查看视频">' + inner + '</a>';
}

function renderFollowingRetweeted(rt) {
  if (!rt || typeof rt !== 'object') return '';
  const author = rt.author || {};
  const parts = ['<div class="wb-follow-retweeted">'];
  parts.push('<div class="wb-follow-retweet-head"><span>@' + escapeHtml(author.screen_name || '微博用户') + '</span>');
  parts.push(rt.url ? '<a class="wb-follow-retweet-link" href="' + escapeHtml(rt.url) + '" target="_blank" rel="noopener noreferrer">原博 ↗</a>' : '');
  parts.push('</div>');
  parts.push(renderFollowingBody(rt.mid || '', rt.text_raw || '', !!rt.is_long_text));
  parts.push(renderFollowingPics(rt.pics));
  parts.push(renderFollowingVideo(rt.video));
  parts.push('</div>');
  return parts.join('');
}

function renderFollowingPost(item) {
  if (!item || typeof item !== 'object') return '';
  const author = item.author || {};
  const mid = String(item.mid || '');
  const parts = ['<article class="wb-follow-item" data-mid="' + escapeHtml(mid) + '">'];
  parts.push(renderFollowingAvatar(author));
  parts.push('<div class="wb-follow-main">');
  parts.push('<div class="wb-follow-head"><div class="wb-follow-author"><strong class="wb-follow-name">' + escapeHtml(author.screen_name || '微博用户') + '</strong>');
  if (author.verified) parts.push('<span class="wb-follow-verified" title="认证账号">V</span>');
  parts.push('<time class="wb-follow-time">' + escapeHtml(formatFollowingTime(item.created_at)) + '</time></div>');
  parts.push(item.url ? '<a class="wb-follow-origin" href="' + escapeHtml(item.url) + '" target="_blank" rel="noopener noreferrer">原博 ↗</a>' : '');
  parts.push('</div>');
  parts.push(renderFollowingBody(mid, item.text_raw || '', !!item.is_long_text));
  parts.push(renderFollowingPics(item.pics));
  parts.push(renderFollowingVideo(item.video));
  parts.push(renderFollowingRetweeted(item.retweeted));
  parts.push('<div class="wb-follow-stats" aria-label="互动统计"><span>转发 ' + escapeHtml(String(item.reposts_count || 0)) + '</span><span>评论 ' + escapeHtml(String(item.comments_count || 0)) + '</span><span>赞 ' + escapeHtml(String(item.attitudes_count || 0)) + '</span></div>');
  parts.push('</div></article>');
  return parts.join('');
}

async function toggleFollowingLongText(btn) {
  const body = btn.closest('.wb-follow-body');
  const textEl = body ? body.querySelector('.wb-follow-text') : null;
  const mid = btn.getAttribute('data-mid');
  if (!mid || !textEl) return;

  if (state.followingExpanded[mid]) {
    textEl.textContent = btn.getAttribute('data-preview') || '';
    state.followingExpanded[mid] = false;
    btn.textContent = '展开全文';
    btn.setAttribute('aria-expanded', 'false');
    return;
  }

  let full = state.followingLongText[mid];
  if (!full) {
    const oldLabel = btn.textContent;
    btn.disabled = true;
    btn.textContent = '加载中…';
    try {
      const res = await fetch('/api/publish/longtext?mid=' + encodeURIComponent(mid));
      const json = await res.json().catch(function() { return {}; });
      if (!res.ok || json.code !== 200 || !json.success || typeof (json.data && json.data.text) !== 'string') {
        throw new Error(json.message || ('HTTP ' + res.status));
      }
      full = json.data.text;
      state.followingLongText[mid] = full;
    } catch (err) {
      btn.disabled = false;
      btn.textContent = oldLabel;
      if (btn.isConnected) showToast('加载全文失败：' + (err.message || '未知错误'), 'error');
      return;
    }
    if (!btn.isConnected) return;
    btn.disabled = false;
  }
  textEl.textContent = full;
  state.followingExpanded[mid] = true;
  btn.textContent = '收起全文';
  btn.setAttribute('aria-expanded', 'true');
}

function bindPostActionHandlers(listEl) {
  listEl.querySelectorAll('.btn-post-vis').forEach(btn => {
    btn.addEventListener('click', async () => {
      const mid = btn.getAttribute('data-mid');
      const card = btn.closest('.publish-post-item');
      const select = card?.querySelector('.post-vis-select');
      if (!mid || !select) return;
      const visible = parseInt(select.value, 10);

      btn.disabled = true;
      try {
        const res = await fetch('/api/publish/visibility', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mid, visible })
        });
        const json = await res.json();
        if (json.code === 200 && json.success) {
          showToast(json.message || '可见范围修改成功', 'success');
          fetchPublishPosts();
        } else {
          showToast(json.message || '修改可见性失败', 'error');
        }
      } catch (err) {
        showToast(`请求失败: ${err.message}`, 'error');
      } finally {
        btn.disabled = false;
      }
    });
  });

  listEl.querySelectorAll('.btn-post-edit').forEach(btn => {
    btn.addEventListener('click', async () => {
      const mid = btn.getAttribute('data-mid');
      const fallbackContent = btn.getAttribute('data-content') || '';
      const fallbackVis = btn.getAttribute('data-vis') || '';
      const midInput = document.getElementById('edit-weibo-mid');
      const checkMsg = document.getElementById('edit-weibo-check-msg');
      const contentBox = document.getElementById('edit-weibo-content');
      const visSelect = document.getElementById('edit-weibo-visible');
      const confirmBtn = document.getElementById('btn-confirm-edit-weibo');

      if (midInput) midInput.value = mid;
      if (contentBox) contentBox.value = fallbackContent;
      if (visSelect) visSelect.value = '';
      if (checkMsg) {
        checkMsg.style.display = 'block';
        checkMsg.classList.remove('ok', 'err');
        checkMsg.textContent = '正在校验该微博是否允许编辑...';
      }
      if (confirmBtn) confirmBtn.disabled = false;

      openModal('modal-edit-weibo');

      try {
        const res = await fetch(`/api/publish/can_edit/${encodeURIComponent(mid)}`);
        const json = await res.json();
        const d = json.data || {};
        if (json.code === 200 && d.can_edit) {
          if (d.content && contentBox) contentBox.value = d.content;
          if (d.visible !== null && d.visible !== undefined && visSelect) {
            visSelect.value = String(d.visible);
          } else if (fallbackVis && visSelect) {
            visSelect.value = String(fallbackVis);
          }
          if (checkMsg) {
            checkMsg.classList.add('ok');
            checkMsg.textContent = `✅ ${d.msg || '当前微博允许编辑'}`;
          }
        } else {
          if (checkMsg) {
            checkMsg.classList.add('err');
            checkMsg.textContent = `⚠️ ${d.msg || json.message || '当前微博可能不可编辑'}`;
          }
        }
      } catch (err) {
        if (checkMsg) {
          checkMsg.classList.add('err');
          checkMsg.textContent = `⚠️ 校验可编辑状态异常: ${err.message}`;
        }
      }
    });
  });

  listEl.querySelectorAll('.btn-post-delete').forEach(btn => {
    btn.addEventListener('click', async () => {
      const mid = btn.getAttribute('data-mid');
      if (!mid) return;
      if (!window.confirm(`确定要永久删除这条微博 (mid: ${mid}) 吗？`)) return;

      btn.disabled = true;
      try {
        const res = await fetch('/api/publish/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mid })
        });
        const json = await res.json();
        if (json.code === 200 && json.success) {
          showToast(json.message || '微博已删除', 'success');
          fetchPublishPosts();
        } else {
          showToast(json.message || '删除失败', 'error');
        }
      } catch (err) {
        showToast(`删除失败: ${err.message}`, 'error');
      } finally {
        btn.disabled = false;
      }
    });
  });
}

function initPublishCenter() {
  const contentEl = document.getElementById('publish-content');
  const charCountEl = document.getElementById('publish-char-count');
  if (contentEl && charCountEl) {
    contentEl.addEventListener('input', () => {
      charCountEl.textContent = `${contentEl.value.length} 字`;
    });
  }

  document.querySelectorAll('.publish-insert-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      if (!contentEl) return;
      const snippet = chip.getAttribute('data-snippet') || '';
      const start = contentEl.selectionStart ?? contentEl.value.length;
      const end = contentEl.selectionEnd ?? contentEl.value.length;
      contentEl.value = contentEl.value.slice(0, start) + snippet + contentEl.value.slice(end);
      contentEl.focus();
      const pos = start + snippet.length;
      contentEl.setSelectionRange(pos, pos);
      contentEl.dispatchEvent(new Event('input'));
    });
  });

  document.getElementById('btn-publish-refresh-status')?.addEventListener('click', fetchPublishStatus);
  document.getElementById('btn-publish-open-cookie')?.addEventListener('click', () => {
    document.getElementById('btn-open-cookie-modal')?.click();
  });

  const scheduleToggle = document.getElementById('publish-schedule-enabled');
  const scheduleInput = document.getElementById('publish-schedule-time');
  if (scheduleToggle && scheduleInput) {
    scheduleToggle.addEventListener('change', () => {
      scheduleInput.disabled = !scheduleToggle.checked;
      if (scheduleToggle.checked && !scheduleInput.value) {
        const d = new Date(Date.now() + 15 * 60 * 1000);
        const pad = n => String(n).padStart(2, '0');
        scheduleInput.value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
      }
    });
  }

  const pickBtn = document.getElementById('btn-publish-pick-images');
  const fileInput = document.getElementById('publish-image-input');
  if (pickBtn && fileInput) {
    pickBtn.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', async () => {
      const files = Array.from(fileInput.files || []);
      fileInput.value = '';
      if (!files.length) return;

      if (state.publishPics.length + files.length > 18) {
        showToast('单条微博最多支持 18 张配图', 'error');
        return;
      }

      pickBtn.disabled = true;
      pickBtn.textContent = '上传中…';
      try {
        for (const file of files) {
          const fd = new FormData();
          fd.append('file', file);
          const res = await fetch('/api/publish/upload_image', { method: 'POST', body: fd });
          const json = await res.json();
          if (json.code === 200 && json.success && json.data) {
            state.publishPics.push({
              ...json.data,
              local_preview_url: URL.createObjectURL(file)
            });
            renderPublishPicGrid();
          } else {
            showToast(json.message || `图片 ${file.name} 上传失败`, 'error');
          }
        }
      } catch (err) {
        showToast(`上传图片异常: ${err.message}`, 'error');
      } finally {
        pickBtn.disabled = false;
        pickBtn.textContent = '▧ 图片';
      }
    });
  }

  async function submitPublish(dryRun) {
    const content = contentEl ? contentEl.value : '';
    const visible = parseInt(document.getElementById('publish-visible')?.value ?? '1', 10);
    const scheduleEnabled = !!document.getElementById('publish-schedule-enabled')?.checked;
    const scheduleTime = scheduleEnabled ? (document.getElementById('publish-schedule-time')?.value || null) : null;
    const resultBox = document.getElementById('publish-result-box');
    const submitBtn = document.getElementById('btn-publish-submit');
    const dryBtn = document.getElementById('btn-publish-dry-run');

    if (submitBtn) submitBtn.disabled = true;
    if (dryBtn) dryBtn.disabled = true;
    try {
      const res = await fetch('/api/publish/post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content,
          visible,
          pics: state.publishPics.map(p => ({ pid: p.pid, type: p.type })),
          schedule_time: scheduleTime,
          dry_run: dryRun
        })
      });
      const json = await res.json();
      if (resultBox) {
        resultBox.style.display = 'block';
        resultBox.classList.remove('ok', 'err');
      }

      if (json.code === 200 && json.success) {
        const d = json.data || {};
        showToast(json.message || '发布成功', 'success');
        if (resultBox) {
          resultBox.classList.add('ok');
          if (dryRun) {
            resultBox.innerHTML = `✅ 干跑校验通过：接口 <code>${escapeHtml(d.endpoint || '')}</code>，可见性 <b>${escapeHtml(d.visible_label || '')}</b>`;
          } else {
            const link = d.url ? `<a href="${escapeHtml(d.url)}" target="_blank" rel="noopener noreferrer" style="color: #93c5fd; margin-left: 10px;">查看微博 ↗</a>` : '';
            resultBox.innerHTML = `✅ ${escapeHtml(json.message || '发布成功')}（mid: <code>${escapeHtml(d.mid || '')}</code>）${link}`;
          }
        }
        if (!dryRun) {
          if (contentEl) {
            contentEl.value = '';
            contentEl.dispatchEvent(new Event('input'));
          }
          revokePublishLocalPreviews(state.publishPics);
          state.publishPics = [];
          renderPublishPicGrid();
          state.publishPostsPage = 1;
          fetchPublishPosts();
        }
      } else {
        showToast(json.message || '发布失败', 'error');
        if (resultBox) {
          resultBox.classList.add('err');
          resultBox.textContent = `❌ ${json.message || '发布失败'}`;
        }
      }
    } catch (err) {
      showToast(`请求异常: ${err.message}`, 'error');
    } finally {
      if (submitBtn) submitBtn.disabled = false;
      if (dryBtn) dryBtn.disabled = false;
    }
  }

  document.getElementById('btn-publish-dry-run')?.addEventListener('click', () => submitPublish(true));
  document.getElementById('btn-publish-submit')?.addEventListener('click', () => submitPublish(false));

  const remoteBtn = document.getElementById('btn-posts-remote');
  const localBtn = document.getElementById('btn-posts-local');
  function updateSourceButtons() {
    if (!remoteBtn || !localBtn) return;
    const source = state.publishPostsSource === 'local' ? 'local' : 'remote';
    remoteBtn.classList.toggle('active', source === 'remote');
    localBtn.classList.toggle('active', source === 'local');
    remoteBtn.setAttribute('aria-pressed', source === 'remote' ? 'true' : 'false');
    localBtn.setAttribute('aria-pressed', source === 'local' ? 'true' : 'false');
    const headingEl = document.getElementById('publish-posts-title');
    if (headingEl) headingEl.textContent = source === 'local' ? '发布记录' : '我的微博';
    updatePublishPager();
  }
  remoteBtn?.addEventListener('click', () => {
    state.publishPostsSource = 'remote';
    state.publishPostsPage = 1;
    updateSourceButtons();
    fetchPublishPosts();
  });
  localBtn?.addEventListener('click', () => {
    state.publishPostsSource = 'local';
    state.publishPostsPage = 1;
    updateSourceButtons();
    fetchPublishPosts();
  });
  document.getElementById('btn-posts-refresh')?.addEventListener('click', () => {
    fetchPublishPosts();
  });
  document.getElementById('btn-posts-prev')?.addEventListener('click', () => {
    if (state.publishPostsLoading || state.publishPostsPage <= 1) return;
    state.publishPostsPage--;
    fetchPublishPosts();
  });
  document.getElementById('btn-posts-next')?.addEventListener('click', () => {
    if (state.publishPostsLoading) return;
    state.publishPostsPage++;
    fetchPublishPosts();
  });
  updateSourceButtons();

  document.getElementById('btn-confirm-edit-weibo')?.addEventListener('click', async () => {
    const mid = document.getElementById('edit-weibo-mid')?.value;
    const content = document.getElementById('edit-weibo-content')?.value || '';
    const visRaw = document.getElementById('edit-weibo-visible')?.value;
    const visible = visRaw === '' ? null : parseInt(visRaw, 10);
    const btn = document.getElementById('btn-confirm-edit-weibo');
    if (!mid) return;

    if (btn) btn.disabled = true;
    try {
      const res = await fetch('/api/publish/edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mid, content, visible, check_first: true })
      });
      const json = await res.json();
      if (json.code === 200 && json.success) {
        showToast(json.message || '编辑成功', 'success');
        closeModal('modal-edit-weibo');
        fetchPublishPosts();
      } else {
        showToast(json.message || '编辑失败', 'error');
      }
    } catch (err) {
      showToast(`编辑失败: ${err.message}`, 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  });
}

// ==========================================
// Following Timeline (/following)
// ==========================================
function resetFollowingUsers() {
  state.followingUsers = [];
  state.followingUsersPage = 0;
  state.followingUsersHasMore = false;
  state.followingUsersTotal = 0;
  state.followingUsersFiltered = false;
  state.followingUsersLoaded = false;
  state.followingUsersError = '';
}

function renderFollowingUser(user) {
  const uid = String((user && user.uid) || '');
  if (!uid) return '';
  const name = String((user && user.screen_name) || '') || '微博用户';
  const avatarUrl = user && user.avatar ? proxyWeiboImageUrl(user.avatar) : '';
  const avatar = avatarUrl
    ? '<img class="wb-follow-avatar-img" src="' + escapeHtml(avatarUrl) + '" alt="" loading="lazy">'
    : escapeHtml(name.slice(0, 1) || '微');
  const verified = user && user.verified ? '<span class="wb-follow-verified" title="认证账号">V</span>' : '';
  const mutual = user && user.follow_me ? '<span class="wb-follow-user-tag">互相关注</span>' : '';
  const href = (user && user.url) ? String(user.url) : ('https://weibo.com/u/' + uid);
  return '<a class="wb-follow-user" href="' + escapeHtml(href) + '" target="_blank" rel="noopener noreferrer" data-uid="' + escapeHtml(uid) + '" title="' + escapeHtml(name) + '">' +
    '<span class="wb-follow-avatar wb-follow-user-avatar" aria-hidden="true">' + avatar + '</span>' +
    '<span class="wb-follow-user-main"><span class="wb-follow-user-name">' + escapeHtml(name) + verified + '</span>' + mutual + '</span>' +
    '</a>';
}

function renderFollowingUsers() {
  const listEl = document.getElementById('following-users-list');
  if (!listEl) return;
  if (state.followingUsersLoading && !state.followingUsers.length) {
    listEl.innerHTML = renderLoadingSkeleton('following-users', '正在加载关注用户…');
    return;
  }
  if (!state.followingUsers.length) {
    listEl.innerHTML = state.followingUsersError
      ? '<div class="wb-empty-state wb-follow-error">加载关注用户失败：' + escapeHtml(state.followingUsersError) + '</div>'
      : '<div class="wb-empty-state">' + (state.followingUsersLoaded ? '暂无关注用户' : '尚未读取') + '</div>';
    return;
  }
  listEl.innerHTML = state.followingUsers.map(renderFollowingUser).join('');
}

function updateFollowingUsersControls() {
  const listEl = document.getElementById('following-users-list');
  if (!listEl) return;
  const countEl = document.getElementById('following-users-count');
  const noteEl = document.getElementById('following-users-note');
  const moreBtn = document.getElementById('btn-following-users-more');
  const refreshBtn = document.getElementById('btn-following-users-refresh');
  const loading = !!state.followingUsersLoading;
  const count = state.followingUsers.length;
  listEl.setAttribute('aria-busy', loading ? 'true' : 'false');
  if (refreshBtn) {
    refreshBtn.disabled = loading;
    refreshBtn.classList.toggle('is-loading', loading);
  }
  if (countEl) {
    if (loading && !count) {
      countEl.textContent = '正在读取…';
    } else if (state.followingUsersError && !count) {
      countEl.textContent = '读取失败';
    } else if (!count) {
      countEl.textContent = state.followingUsersLoaded ? '暂无关注用户' : '尚未读取';
    } else if (state.followingUsersTotal > count) {
      countEl.textContent = '已加载 ' + count + ' 人 · 微博显示 ' + state.followingUsersTotal + ' 人';
    } else {
      countEl.textContent = '已关注 ' + count + ' 人';
    }
  }
  if (noteEl) noteEl.hidden = !state.followingUsersFiltered;
  if (moreBtn) {
    moreBtn.hidden = !state.followingUsersHasMore;
    moreBtn.disabled = loading;
    moreBtn.textContent = '加载更多';
  }
}

async function fetchFollowingUsers(options) {
  const append = !!(options && options.append);
  const listEl = document.getElementById('following-users-list');
  if (!listEl || state.followingUsersLoading) return;

  const hadUsers = state.followingUsers.length > 0;
  const requestId = ++state.followingUsersRequest;
  state.followingUsersLoading = true;
  if (!append) state.followingUsersError = '';
  const nextPage = append ? state.followingUsersPage + 1 : 1;
  updateFollowingUsersControls();
  setRefreshBusy(listEl, true, !append && hadUsers);
  if (!hadUsers) renderFollowingUsers();

  let rendered = false;
  try {
    const res = await fetch('/api/publish/following-users?page=' + encodeURIComponent(String(nextPage)));
    const json = await res.json().catch(function() { return {}; });
    if (requestId !== state.followingUsersRequest) return;
    if (!res.ok || json.code !== 200 || !json.success) throw new Error(json.message || ('HTTP ' + res.status));
    const d = json.data || {};
    const items = Array.isArray(d.items) ? d.items : [];
    const merged = append ? state.followingUsers.slice() : [];
    const known = new Set(merged.map(function(u) { return String((u && u.uid) || ''); }));
    items.forEach(function(user) {
      const uid = String((user && user.uid) || '');
      if (!uid || known.has(uid)) return;
      known.add(uid);
      merged.push(user);
    });
    state.followingUsers = merged;
    state.followingUsersPage = nextPage;
    state.followingUsersHasMore = !!d.has_more;
    state.followingUsersTotal = Number(d.total_number) || 0;
    state.followingUsersFiltered = !!d.filtered;
    state.followingUsersLoaded = true;
    state.followingUsersError = '';
    rendered = true;
  } catch (err) {
    if (requestId !== state.followingUsersRequest) return;
    const message = (err && err.message) || '未知错误';
    if (append) {
      state.followingUsersError = message;
      showToast('加载更多关注用户失败：' + message, 'error');
    } else if (hadUsers) {
      // A failed refresh keeps the list and its counters exactly as they were.
      showToast('刷新关注用户失败：' + message, 'error');
    } else {
      state.followingUsersError = message;
      state.followingUsers = [];
      state.followingUsersPage = 0;
      state.followingUsersHasMore = false;
      state.followingUsersTotal = 0;
      state.followingUsersFiltered = false;
    }
  } finally {
    if (requestId === state.followingUsersRequest) {
      state.followingUsersLoading = false;
      setRefreshBusy(listEl, false);
      if (rendered || !state.followingUsers.length) renderFollowingUsers();
      updateFollowingUsersControls();
    }
  }
}


function initFollowingCenter() {
  const listEl = document.getElementById('following-posts-list');
  if (!listEl) return;

  document.getElementById('btn-following-refresh')?.addEventListener('click', () => {
    if (state.followingPostsLoading) return;
    fetchFollowingPosts({ refresh: true });
  });
  document.getElementById('btn-following-prev')?.addEventListener('click', () => {
    if (state.followingPostsLoading || state.followingPostsPage <= 1) return;
    state.followingPostsPage--;
    fetchFollowingPosts();
  });
  document.getElementById('btn-following-next')?.addEventListener('click', () => {
    if (state.followingPostsLoading || !state.followingHasMore || !state.followingNextCursor) return;
    state.followingCursors.push(state.followingNextCursor);
    state.followingPostsPage++;
    fetchFollowingPosts();
  });
  listEl.addEventListener('click', event => {
    const btn = event.target && event.target.closest ? event.target.closest('.wb-follow-expand') : null;
    if (btn) toggleFollowingLongText(btn);
  });
  document.getElementById('btn-following-users-refresh')?.addEventListener('click', () => {
    if (state.followingUsersLoading) return;
    fetchFollowingUsers();
  });
  document.getElementById('btn-following-users-more')?.addEventListener('click', () => {
    if (state.followingUsersLoading || !state.followingUsersHasMore) return;
    fetchFollowingUsers({ append: true });
  });
  renderFollowingUsers();
  updateFollowingUsersControls();
  updateFollowingPager();
}

// ==========================================
// Weibo Direct Message & Group Chat Center (/chat)
// WebIM history uses the pass-through; voice files and local directories have dedicated routes.
// ==========================================
function renderChatTrace(json) {
  const el = document.getElementById('chat-passthrough-trace');
  if (!el) return;
  const trace = Array.isArray(json?.passthrough) ? json.passthrough : [];
  if (!trace.length) return;
  el.innerHTML = '🔌 透传链路：' + trace.map(t => {
    const okCls = t.status && t.status < 400 ? 'trace-ok' : 'trace-err';
    return `<span class="chat-trace-chip ${okCls}" title="${escapeHtml(t.upstream || '')}">${escapeHtml(t.method)} ${escapeHtml(t.path)} · ${escapeHtml(String(t.status))}</span>`;
  }).join(' ');
}

async function loadChatView() {
  await Promise.all([fetchChatStatus(), fetchChatContacts(), fetchChatVoiceDirectory()]);
  if (state.chatActiveTargetId) {
    await fetchChatMessages();
  }
}

async function fetchChatStatus() {
  const bar = document.getElementById('chat-auth-bar');
  if (!bar) return;
  const checkBtn = document.getElementById('btn-chat-check-auth');
  // Re-checking the connection never blanks the status bar that is already on screen.
  const keepCurrent = state.chatStatus !== null;
  if (checkBtn) {
    checkBtn.disabled = true;
    checkBtn.classList.add('is-loading');
  }
  try {
    const res = await fetch('/api/chat/status');
    const json = await res.json();
    if (!res.ok || (json.code !== undefined && json.code !== 200)) throw new Error(json.message || ('HTTP ' + res.status));
    const data = json.data || {};
    state.chatStatus = data;
    if (data.authenticated) {
      const name = data.screen_name || data.uid || '已登录';
      bar.className = 'publish-auth-bar auth-ok';
      bar.innerHTML = `<span>私信已连接：<strong>${escapeHtml(name)}</strong></span>`;
    } else {
      bar.className = 'publish-auth-bar auth-warn';
      bar.innerHTML = `<span>${escapeHtml(data.message || '私信未登录，请更新 Cookie')}</span><a href="/settings">更新 Cookie →</a>`;
    }
  } catch (err) {
    if (keepCurrent) {
      showToast('刷新私信状态失败：' + (err.message || '未知错误'), 'error');
    } else {
      bar.className = 'publish-auth-bar auth-warn';
      bar.innerHTML = `<span>连接私信失败：${escapeHtml(err.message)}</span>`;
    }
  } finally {
    if (checkBtn) {
      checkBtn.disabled = false;
      checkBtn.classList.remove('is-loading');
    }
  }
}


async function fetchChatContacts() {
  const listEl = document.getElementById('chat-contacts-list');
  if (!listEl) return;
  const kw = (document.getElementById('chat-search-input')?.value || '').trim();
  const params = new URLSearchParams({
    count: '50',
    unfollow: state.chatUnfollowBox ? '1' : '0',
    include_group: '1'
  });
  if (kw) params.set('keyword', kw);

  const requestId = ++state.chatContactsRequest;
  const keepCurrent = state.chatContacts.length > 0 && listEl.childElementCount > 0;
  state.chatContactsLoading = true;
  setRefreshIcon('btn-chat-refresh-contacts', true);
  if (keepCurrent) {
    setRefreshBusy(listEl, true, true);
  } else {
    listEl.innerHTML = renderLoadingSkeleton('chat-contacts', '正在加载会话…');
    setRefreshBusy(listEl, true, false);
  }

  try {
    const res = await fetch(`/api/chat/contacts?${params.toString()}`);
    const json = await res.json();
    if (requestId !== state.chatContactsRequest) return;
    if (!res.ok || (json.code !== undefined && json.code !== 200)) throw new Error(json.message || ('HTTP ' + res.status));
    renderChatTrace(json);
    const data = json.data || {};
    const contacts = data.contacts || [];
    state.chatContacts = contacts;

    if (!contacts.length) {
      listEl.innerHTML = `<div style="text-align:center;color:var(--text-dim);padding:32px 14px;font-size:0.84rem;">${escapeHtml(data.message || '暂无私信会话')}</div>`;
      return;
    }

    listEl.innerHTML = contacts.map(c => {
      const id = String(c.id || '');
      const activeClass = id === state.chatActiveTargetId ? 'active' : '';
      const badgeType = c.is_group ? '<span class="badge-tag" style="font-size:0.68rem;padding:1px 6px;">群聊</span>' : '';
      const unreadBadge = c.unread_count > 0
        ? `<span class="chat-unread-badge">${c.unread_count > 99 ? '99+' : c.unread_count}</span>`
        : '';
      const avatarUrl = c.avatar ? proxyWeiboImageUrl(c.avatar) : '/static/img/logo.svg';
      const snippet = c.last_text || (c.is_group ? `群号: ${id}` : `UID: ${id}`);
      return `
        <div class="chat-contact-item ${activeClass}" data-id="${escapeHtml(id)}" data-name="${escapeHtml(c.name || id)}" data-group="${c.is_group ? '1' : '0'}">
          <img src="${escapeHtml(avatarUrl)}" alt="avatar" class="chat-contact-avatar" onerror="this.src='/static/img/logo.svg'">
          <div class="chat-contact-body">
            <div class="chat-contact-top">
              <span class="chat-contact-name">${escapeHtml(c.name || id)} ${badgeType}</span>
              ${unreadBadge}
            </div>
            <div class="chat-contact-snippet">${escapeHtml(snippet)}</div>
          </div>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('.chat-contact-item').forEach(el => {
      el.addEventListener('click', () => {
        const tid = el.getAttribute('data-id') || '';
        const tname = el.getAttribute('data-name') || tid;
        const isGroup = el.getAttribute('data-group') === '1';
        selectChatTarget(tid, tname, isGroup);
      });
    });
  } catch (err) {
    if (requestId !== state.chatContactsRequest) return;
    if (keepCurrent) {
      showToast('刷新会话失败：' + (err.message || '未知错误'), 'error');
    } else {
      listEl.innerHTML = `<div style="text-align:center;color:var(--accent-rose);padding:24px;font-size:0.84rem;">加载会话失败: ${escapeHtml(err.message)}</div>`;
    }
  } finally {
    if (requestId === state.chatContactsRequest) {
      state.chatContactsLoading = false;
      setRefreshBusy(listEl, false);
      setRefreshIcon('btn-chat-refresh-contacts', false);
    }
  }
}

function selectChatTarget(targetId, targetName = '', isGroup = null) {
  const cleanId = String(targetId || '').trim();
  if (!cleanId) return;
  const groupFlag = isGroup !== null ? Boolean(isGroup) : (cleanId.length >= 15);
  state.chatActiveTargetId = cleanId;
  state.chatActiveTargetName = targetName || cleanId;
  state.chatActiveIsGroup = groupFlag;
  state.chatMessages = [];
  state.chatMessagesLoaded = false;
  renderChatMessages();

  const titleEl = document.getElementById('chat-active-title');
  const subEl = document.getElementById('chat-active-subtitle');
  if (titleEl) {
    titleEl.textContent = `${state.chatActiveTargetName} ${groupFlag ? '(群聊)' : '(私信)'}`;
  }
  if (subEl) {
    subEl.textContent = `${groupFlag ? 'GID' : 'UID'}: ${cleanId}${state.chatUnfollowBox ? ' · 未关注人私信箱' : ''}`;
  }

  ['btn-chat-mark-read', 'btn-chat-delete-conv', 'btn-chat-refresh-msgs'].forEach(btnId => {
    const b = document.getElementById(btnId);
    if (b) b.disabled = false;
  });

  document.querySelectorAll('.chat-contact-item').forEach(el => {
    if (el.getAttribute('data-id') === cleanId) {
      el.classList.add('active');
    } else {
      el.classList.remove('active');
    }
  });

  fetchChatMessages();
}

// The WebIM direct history is newest-first but group history is oldest-first.
// Normalize both to chronological order based on message time, then numeric mid.
function sortChatMessagesChronologically(messages) {
  return (Array.isArray(messages) ? messages : [])
    .map((message, originalIndex) => ({message, originalIndex}))
    .sort((a, b) => {
      const timeA = Date.parse(String(a.message?.created_at || '').trim());
      const timeB = Date.parse(String(b.message?.created_at || '').trim());
      if (Number.isFinite(timeA) && Number.isFinite(timeB) && timeA !== timeB) {
        return timeA - timeB;
      }
      const midA = String(a.message?.mid || '').trim();
      const midB = String(b.message?.mid || '').trim();
      if (/^\d+$/.test(midA) && /^\d+$/.test(midB)) {
        const bigMidA = BigInt(midA);
        const bigMidB = BigInt(midB);
        if (bigMidA !== bigMidB) return bigMidA < bigMidB ? -1 : 1;
      }
      return a.originalIndex - b.originalIndex;
    })
    .map(entry => entry.message);
}

const CHAT_VOICE_WAVE_HEIGHTS = [34, 61, 43, 82, 58, 96, 72, 49, 88, 63, 39, 68, 45];

function renderChatVoiceCard(message) {
  const ids = (Array.isArray(message.voice_ids) ? message.voice_ids : [])
    .map(id => String(id ?? '').trim())
    .filter(Boolean);
  const bars = CHAT_VOICE_WAVE_HEIGHTS.map(height => `<i style="--wave-height:${height}%"></i>`).join('');
  const idMarkup = ids.length
    ? `<span class="chat-voice-label">音频 ID</span>${ids.map(id => `<code class="chat-voice-id">${escapeHtml(id)}</code>`).join('')}`
    : '<code class="chat-voice-id chat-voice-id-missing">未提供可下载的音频 ID</code>';
  return `<div class="chat-voice-card">
    <span class="chat-voice-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" focusable="false"><rect x="9" y="3.5" width="6" height="10.5" rx="3"></rect><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5M8.5 20.5h7"></path></svg></span>
    <strong class="chat-voice-title">语音消息</strong>
    <span class="chat-voice-wave" aria-hidden="true">${bars}</span>
    <span class="chat-voice-meta">${idMarkup}</span>
  </div>`;
}

async function fetchChatMessages() {
  const box = document.getElementById('chat-messages-box');
  if (!box || !state.chatActiveTargetId) return;
  const targetKey = (state.chatActiveIsGroup ? 'g:' : 'u:') + state.chatActiveTargetId + (state.chatUnfollowBox ? ':unfollow' : ':follow');
  // Refreshing the conversation on screen keeps the current messages until the new ones arrive.
  const keepCurrent = box.dataset.targetKey === targetKey && state.chatMessages.length > 0;
  const requestId = ++state.chatMessageRequest;
  state.chatMessagesLoading = true;
  if (keepCurrent) {
    setRefreshBusy(box, true, true);
  } else {
    delete box.dataset.targetKey;
    state.chatMessagesLoaded = false;
    box.innerHTML = renderLoadingSkeleton('chat-messages', '正在读取消息…');
    setRefreshBusy(box, true, false);
  }
  updateChatVoiceControls();

  const params = new URLSearchParams({
    count: '30',
    unfollow: state.chatUnfollowBox ? '1' : '0'
  });
  if (state.chatActiveIsGroup) {
    params.set('gid', state.chatActiveTargetId);
  } else {
    params.set('uid', state.chatActiveTargetId);
  }

  try {
    const res = await fetch(`/api/chat/messages?${params.toString()}`);
    const json = await res.json();
    if (requestId !== state.chatMessageRequest) return;
    renderChatTrace(json);
    const data = json.data || {};
    if (!res.ok || !data.ok) throw new Error(data.message || json.message || '读取消息失败');
    state.chatMessages = sortChatMessagesChronologically(data.messages || data.items || []);
    state.chatMessagesLoaded = true;
    box.dataset.targetKey = targetKey;
    renderChatMessages();
  } catch (err) {
    if (requestId !== state.chatMessageRequest) return;
    if (keepCurrent) {
      showToast('刷新消息失败：' + (err.message || '未知错误'), 'error');
    } else {
      state.chatMessages = [];
      state.chatMessagesLoaded = false;
      box.innerHTML = `<div class="chat-voice-error">加载消息失败: ${escapeHtml(err.message)}</div>`;
    }
  } finally {
    if (requestId === state.chatMessageRequest) {
      state.chatMessagesLoading = false;
      setRefreshBusy(box, false);
      updateChatVoiceControls();
    }
  }
}


function renderChatMessages() {
    const box = document.getElementById('chat-messages-box');
    if (!box) return;
    const messages = state.chatMessages.filter(m => !state.chatVoicesOnly || m.is_voice);
    updateChatVoiceControls();

    if (!messages.length) {
      const hint = !state.chatActiveTargetId ? '请选择会话查看消息' : (!state.chatMessagesLoaded ? '正在读取消息…' : (state.chatVoicesOnly ? '本页没有语音消息' : '暂无历史消息'));
      box.innerHTML = `<div style="text-align:center;color:var(--text-dim);padding:48px 20px;font-size:0.86rem;">${hint}</div>`;
      return;
    }

    const myUid = String(state.chatStatus?.uid || '');
    box.innerHTML = messages.map(m => {
      const mid = String(m.mid || '');
      const senderUid = String(m.sender_uid || '');
      const isMine = myUid && senderUid === myUid;
      const alignClass = isMine ? 'chat-msg-mine' : 'chat-msg-other';
      const fidsBadge = (!m.is_voice && m.fids && m.fids.length)
        ? `<div style="margin-top:6px;font-size:0.76rem;color:var(--accent-cyan);">📎 附件 FID: <code>${escapeHtml(m.fids.join(', '))}</code> (media_type=${escapeHtml(String(m.media_type || 0))})</div>`
        : '';
      const rawText = String(m.text || '').trim();
      const hasVoiceCaption = rawText && rawText !== '分享语音' && rawText !== '(空消息或富媒体消息)';
      const messageBody = m.is_voice
        ? `${hasVoiceCaption ? `<div class="chat-msg-text chat-voice-caption">${escapeHtml(rawText)}</div>` : ''}${renderChatVoiceCard(m)}`
        : `<div class="chat-msg-text">${escapeHtml(m.text || '(空消息或富媒体消息)')}</div>${fidsBadge}`;
      return `
        <div class="chat-msg-item ${alignClass}" data-mid="${escapeHtml(mid)}">
          <div class="chat-msg-meta">
            <strong>${escapeHtml(m.sender_name || senderUid || '未知用户')}</strong>
            <span>${escapeHtml(m.created_at || '')}</span>
            <span style="opacity:0.65;">MID: ${escapeHtml(mid)}</span>
          </div>
          <div class="chat-msg-bubble${m.is_voice ? ' chat-msg-bubble-voice' : ''}">
            ${messageBody}
          </div>
          <div class="chat-msg-actions">
            ${isMine ? `<button type="button" class="btn-link-action chat-action-recall" data-mid="${escapeHtml(mid)}">↩️ 撤回</button>` : ''}
            <button type="button" class="btn-link-action chat-action-delete" data-mid="${escapeHtml(mid)}">🗑️ 删除</button>
          </div>
        </div>
      `;
    }).join('');

    box.scrollTop = box.scrollHeight;

    box.querySelectorAll('.chat-action-recall').forEach(btn => {
      btn.addEventListener('click', () => handleChatRecall(btn.getAttribute('data-mid')));
    });
    box.querySelectorAll('.chat-action-delete').forEach(btn => {
      btn.addEventListener('click', () => handleChatDeleteMsg(btn.getAttribute('data-mid')));
    });
}

function updateChatVoiceControls() {
  const voices = state.chatMessages.filter(m => m.is_voice);
  const count = document.getElementById('chat-voice-count');
  if (count) count.textContent = state.chatMessagesLoaded ? `本页 ${state.chatMessages.length} 条消息 · ${voices.length} 条语音` : '选择会话后查看最近 30 条消息中的语音';
  const download = document.getElementById('btn-chat-download-voices');
  if (download) {
    download.disabled = state.chatVoiceDownloading || !state.chatMessagesLoaded || !voices.length;
    download.textContent = state.chatVoiceDownloading ? '⏳ 正在下载…' : '⬇️ 下载本页语音';
  }
  const refresh = document.getElementById('btn-chat-refresh-msgs');
  if (refresh) {
    refresh.disabled = !state.chatActiveTargetId || !!state.chatMessagesLoading;
    refresh.classList.toggle('is-loading', !!state.chatMessagesLoading);
  }
  const directory = state.chatVoiceDirectory;
  const path = document.getElementById('chat-voice-directory');
  if (path) {
    const suffix = directory?.exists === false
      ? '（下载后创建）'
      : directory?.directory_token ? '' : '（仅可在运行服务的电脑上打开）';
    path.textContent = directory?.path ? `${directory.path}${suffix}` : '暂无法读取目录';
  }
  const open = document.getElementById('btn-chat-open-voice-dir');
  if (open) open.disabled = !directory?.directory_token;
}

async function fetchChatVoiceDirectory() {
  // Keep the exact last download directory available across conversation changes.
  if (state.chatVoiceDirectory?.directory_token) return;
  try {
    const res = await fetch('/api/chat/voices/directory');
    const json = await res.json();
    if (!res.ok) throw new Error(json.message || '读取目录失败');
    if (!state.chatVoiceDirectory?.directory_token) state.chatVoiceDirectory = json.data || null;
  } catch (_) { /* Download remains usable if directory lookup fails. */ }
  updateChatVoiceControls();
}

async function downloadChatVoices() {
  if (state.chatVoiceDownloading || !state.chatActiveTargetId || !state.chatMessagesLoaded) return;
  const payload = {count: 30, unfollow: state.chatUnfollowBox};
  payload[state.chatActiveIsGroup ? 'gid' : 'uid'] = state.chatActiveTargetId;
  const targetName = state.chatActiveTargetName || state.chatActiveTargetId;
  const result = document.getElementById('chat-voice-result');
  state.chatVoiceDownloading = true;
  updateChatVoiceControls();
  if (result) { result.hidden = false; result.textContent = `正在下载 ${targetName} 最近 30 条消息中的语音，请稍候…`; }
  try {
    const res = await fetch('/api/chat/voices/download', {
      method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload)
    });
    const json = await res.json();
    renderChatTrace(json);
    const data = json.data || {};
    if (data.directory_token) state.chatVoiceDirectory = {path: data.output_dir, exists: true, directory_token: data.directory_token};
    const items = Array.isArray(data.items) ? data.items : [];
    const summary = `${targetName}：新下载 ${data.downloaded || 0}，已存在 ${data.skipped || 0}，失败 ${data.failed || 0}`;
    if (result) result.innerHTML = `<div class="${data.ok ? 'chat-voice-success' : 'chat-voice-error'}">${escapeHtml(summary)}</div><div>${escapeHtml(data.message || json.message || '')}</div>${items.length ? `<details><summary>查看 ${items.length} 项结果</summary><ul>${items.map(item => `<li class="${item.status === 'failed' ? 'chat-voice-error' : ''}">${escapeHtml(item.voice_id || '未知语音')} · ${escapeHtml(({downloaded: '已下载', skipped: '已存在', failed: '失败'})[item.status] || item.status)}${item.error ? '：' + escapeHtml(item.error) : ''}${item.path ? ' · ' + escapeHtml(item.path) : ''}</li>`).join('')}</ul></details>` : ''}`;
    showToast(data.ok ? summary : (data.message || json.message || '语音下载失败'), data.ok ? 'success' : 'error');
  } catch (err) {
    if (result) result.textContent = `下载失败：${err.message}`;
    showToast(`语音下载失败：${err.message}`, 'error');
  } finally {
    state.chatVoiceDownloading = false;
    updateChatVoiceControls();
  }
}

async function openChatVoiceDirectory() {
  const token = state.chatVoiceDirectory?.directory_token;
  if (!token) return;
  const button = document.getElementById('btn-chat-open-voice-dir');
  if (button) button.disabled = true;
  try {
    const res = await fetch('/api/chat/voices/open-directory', {
      method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({directory_token: token})
    });
    const json = await res.json();
    if (!res.ok || !json.data?.ok) {
      // 服务重启/目录被删后旧令牌会失效；清除后重新读取默认目录，403 则保持禁用。
      if ([400, 403, 404].includes(res.status) && state.chatVoiceDirectory?.directory_token === token) {
        state.chatVoiceDirectory = {...state.chatVoiceDirectory, exists: res.status === 404 ? false : state.chatVoiceDirectory.exists, directory_token: ''};
        if (res.status !== 403) await fetchChatVoiceDirectory();
      }
      throw new Error(json.message || '打开目录失败');
    }
    showToast(json.message || '已请求在运行服务的电脑上打开音频目录', 'success');
  } catch (err) { showToast(err.message, 'error'); }
  finally { updateChatVoiceControls(); }
}

async function submitChatMessage(dryRun = false) {
  const resultEl = document.getElementById('chat-send-result');
  const textEl = document.getElementById('chat-input-text');
  const sendBtn = document.getElementById('btn-chat-send');
  const dryBtn = document.getElementById('btn-chat-dry-run');

  const manualInput = (document.getElementById('chat-manual-target')?.value || '').trim();
  if (!state.chatActiveTargetId && manualInput) {
    selectChatTarget(manualInput, manualInput, manualInput.length >= 15);
  }
  if (!state.chatActiveTargetId) {
    showToast('请先选择左侧联系人/群聊，或输入目标 UID/GID', 'error');
    return;
  }

  const text = (textEl?.value || '').trim();
  if (!text && !state.chatSelectedFile) {
    showToast('请输入私信文字内容或选择要发送的附件', 'error');
    return;
  }

  if (sendBtn) sendBtn.disabled = true;
  if (dryBtn) dryBtn.disabled = true;
  if (resultEl) resultEl.textContent = dryRun ? '🧪 正在执行干跑校验...' : '🚀 正在发送消息...';

  try {
    let res;
    if (state.chatSelectedFile) {
      const formData = new FormData();
      if (state.chatActiveIsGroup) {
        formData.append('gid', state.chatActiveTargetId);
      } else {
        formData.append('uid', state.chatActiveTargetId);
      }
      formData.append('text', text);
      formData.append('dry_run', dryRun ? '1' : '0');
      formData.append('file', state.chatSelectedFile);
      res = await fetch('/api/chat/send', { method: 'POST', body: formData });
    } else {
      const payload = {
        text,
        dry_run: dryRun
      };
      if (state.chatActiveIsGroup) {
        payload.gid = state.chatActiveTargetId;
      } else {
        payload.uid = state.chatActiveTargetId;
      }
      res = await fetch('/api/chat/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    }

    const json = await res.json();
    renderChatTrace(json);
    const data = json.data || {};
    if (res.ok && data.ok) {
      showToast(data.message || (dryRun ? '干跑校验通过' : '私信发送成功'), 'success');
      if (resultEl) {
        resultEl.innerHTML = `<span style="color:var(--accent-emerald);">✅ ${escapeHtml(data.message || '成功')} ${data.mid ? `(MID: ${escapeHtml(String(data.mid))})` : ''}</span>`;
      }
      if (!dryRun) {
        if (textEl) textEl.value = '';
        clearChatSelectedFile();
        await fetchChatMessages();
        await fetchChatContacts();
      }
    } else {
      const msg = data.message || json.message || '发送失败';
      showToast(msg, 'error');
      if (resultEl) {
        resultEl.innerHTML = `<span style="color:var(--accent-rose);">❌ ${escapeHtml(msg)}</span>`;
      }
    }
  } catch (err) {
    showToast(`发送异常: ${err.message}`, 'error');
    if (resultEl) resultEl.textContent = `❌ 发送异常: ${err.message}`;
  } finally {
    if (sendBtn) sendBtn.disabled = false;
    if (dryBtn) dryBtn.disabled = false;
  }
}

async function handleChatRecall(mid) {
  if (!mid) return;
  if (!confirm(`确定撤回消息 MID: ${mid} 吗？（仅发送后 3 分钟内支持撤回）`)) return;
  try {
    const payload = { mid };
    if (state.chatActiveIsGroup) payload.gid = state.chatActiveTargetId;
    const res = await fetch('/api/chat/recall', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const json = await res.json();
    renderChatTrace(json);
    if (res.ok && json.data?.ok) {
      showToast(json.message || '消息已撤回', 'success');
      fetchChatMessages();
    } else {
      showToast(json.message || '撤回失败', 'error');
    }
  } catch (err) {
    showToast(`撤回异常: ${err.message}`, 'error');
  }
}

async function handleChatDeleteMsg(mid = '') {
  const isConv = !mid;
  const confirmText = isConv
    ? `确定删除与 ${state.chatActiveTargetName} (${state.chatActiveTargetId}) 的整个会话吗？`
    : `确定删除单条消息 MID: ${mid} 吗？`;
  if (!confirm(confirmText)) return;

  try {
    const payload = {
      mid: mid || '',
      unfollow: state.chatUnfollowBox
    };
    if (state.chatActiveIsGroup) {
      payload.gid = state.chatActiveTargetId;
    } else {
      payload.uid = state.chatActiveTargetId;
    }
    const res = await fetch('/api/chat/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const json = await res.json();
    renderChatTrace(json);
    if (res.ok && json.data?.ok) {
      showToast(json.message || '删除成功', 'success');
      if (isConv) {
        fetchChatContacts();
      }
      fetchChatMessages();
    } else {
      showToast(json.message || '删除失败', 'error');
    }
  } catch (err) {
    showToast(`删除异常: ${err.message}`, 'error');
  }
}

async function handleChatMarkRead() {
  if (!state.chatActiveTargetId) return;
  try {
    const payload = { unfollow: state.chatUnfollowBox };
    if (state.chatActiveIsGroup) {
      payload.gid = state.chatActiveTargetId;
    } else {
      payload.uid = state.chatActiveTargetId;
    }
    const res = await fetch('/api/chat/read', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const json = await res.json();
    renderChatTrace(json);
    if (res.ok && json.data?.ok) {
      showToast(json.message || '已标记为已读', 'success');
      fetchChatContacts();
    } else {
      showToast(json.message || '标记已读失败', 'error');
    }
  } catch (err) {
    showToast(`操作失败: ${err.message}`, 'error');
  }
}

function clearChatSelectedFile() {
  state.chatSelectedFile = null;
  const fileInput = document.getElementById('chat-file-input');
  const badge = document.getElementById('chat-file-badge');
  const clearBtn = document.getElementById('btn-chat-clear-file');
  if (fileInput) fileInput.value = '';
  if (badge) {
    badge.style.display = 'none';
    badge.textContent = '';
  }
  if (clearBtn) clearBtn.style.display = 'none';
}

function initChatCenter() {
  document.getElementById('chat-voices-only')?.addEventListener('change', e => {
    state.chatVoicesOnly = e.target.checked;
    renderChatMessages();
  });
  document.getElementById('btn-chat-download-voices')?.addEventListener('click', downloadChatVoices);
  document.getElementById('btn-chat-open-voice-dir')?.addEventListener('click', openChatVoiceDirectory);
  document.getElementById('btn-chat-check-auth')?.addEventListener('click', fetchChatStatus);
  document.getElementById('btn-chat-refresh-contacts')?.addEventListener('click', fetchChatContacts);
  document.getElementById('btn-chat-search')?.addEventListener('click', fetchChatContacts);
  document.getElementById('chat-search-input')?.addEventListener('keydown', e => {
    if (e.key === 'Enter') fetchChatContacts();
  });

  const normalBoxBtn = document.getElementById('btn-chat-box-normal');
  const unfollowBoxBtn = document.getElementById('btn-chat-box-unfollow');
  normalBoxBtn?.addEventListener('click', () => {
    state.chatUnfollowBox = false;
    normalBoxBtn.className = 'wb-segment-btn active';
    normalBoxBtn.setAttribute('aria-pressed', 'true');
    if (unfollowBoxBtn) {
      unfollowBoxBtn.className = 'wb-segment-btn';
      unfollowBoxBtn.setAttribute('aria-pressed', 'false');
    }
    fetchChatContacts();
  });
  unfollowBoxBtn?.addEventListener('click', () => {
    state.chatUnfollowBox = true;
    unfollowBoxBtn.className = 'wb-segment-btn active';
    unfollowBoxBtn.setAttribute('aria-pressed', 'true');
    if (normalBoxBtn) {
      normalBoxBtn.className = 'wb-segment-btn';
      normalBoxBtn.setAttribute('aria-pressed', 'false');
    }
    fetchChatContacts();
  });

  document.getElementById('btn-chat-open-target')?.addEventListener('click', () => {
    const val = (document.getElementById('chat-manual-target')?.value || '').trim();
    if (!val) {
      showToast('请输入目标 UID 或群号 GID', 'error');
      return;
    }
    selectChatTarget(val, val, val.length >= 15);
  });

  document.getElementById('btn-chat-mark-read')?.addEventListener('click', handleChatMarkRead);
  document.getElementById('btn-chat-delete-conv')?.addEventListener('click', () => handleChatDeleteMsg(''));
  document.getElementById('btn-chat-refresh-msgs')?.addEventListener('click', fetchChatMessages);

  const fileInput = document.getElementById('chat-file-input');
  const badge = document.getElementById('chat-file-badge');
  const clearBtn = document.getElementById('btn-chat-clear-file');
  document.getElementById('btn-chat-pick-file')?.addEventListener('click', () => fileInput?.click());
  fileInput?.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    state.chatSelectedFile = file;
    if (badge) {
      badge.textContent = `${file.name} (${(file.size / 1024).toFixed(1)} KB)`;
      badge.style.display = 'inline';
    }
    if (clearBtn) clearBtn.style.display = 'inline-block';
  });
  clearBtn?.addEventListener('click', clearChatSelectedFile);

  document.getElementById('btn-chat-dry-run')?.addEventListener('click', () => submitChatMessage(true));
  document.getElementById('btn-chat-send')?.addEventListener('click', () => submitChatMessage(false));
  document.getElementById('chat-input-text')?.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      submitChatMessage(false);
    }
  });
}
