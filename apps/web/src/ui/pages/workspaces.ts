/**
 * Task-oriented workspace hubs.
 *
 * The existing business pages remain the source of truth for forms and API
 * actions. These hubs provide a small number of decisions and route the user
 * to the relevant legacy view without duplicating business state in the UI.
 */
export const workspacePages = `
<section class="page workspace-hub" id="page-growth" hidden>
  <div class="workspace-heading"><div><p class="eyebrow">GROWTH WORKSPACE</p><h1>增长</h1></div><button class="btn" type="button" data-task="campaign">新建活动</button></div>
  <div class="workspace-grid workspace-grid-three">
    <article class="task-card task-card-primary"><span class="task-kicker">01 · PLAN</span><h2>活动与优惠</h2><p>关联产品和素材，生成来源链接。</p></article>
    <article class="task-card"><span class="task-kicker">02 · REVIEW</span><h2>内容审批</h2><p>完成逐语种审阅和孟语复核。</p><button class="btn secondary" type="button" data-task="content">生成内容草稿</button></article>
    <article class="task-card"><span class="task-kicker">03 · ON CAMPUS</span><h2>校园活动</h2><p>补齐时间和容量后开放报名。</p><button class="btn secondary" type="button" data-page="campus">进入校园活动</button></article>
  </div>
  <article class="workspace-queue"><div class="section-heading"><div><span class="task-kicker">NEXT ACTIONS</span><h2>增长任务</h2></div><button class="btn small secondary" type="button" data-page="home">返回今日</button></div><div id="growth-queue" class="task-list"></div></article>
</section>

<section class="page workspace-hub" id="page-customers" hidden>
  <div class="workspace-heading"><div><p class="eyebrow">CUSTOMER WORKSPACE</p><h1>客户</h1></div><button class="btn" type="button" data-task="outreach">创建触达任务</button></div>
  <div class="workspace-grid workspace-grid-two">
    <article class="task-card task-card-primary"><span class="task-kicker">MEMBERS</span><h2>会员触达</h2><p>预览、冻结并审批；无连接器时不发送。</p></article>
    <article class="task-card"><span class="task-kicker">VOICE</span><h2>顾客反馈</h2><p>处理工单并记录人工执行。</p><button class="btn secondary" type="button" data-task="feedback">登记反馈</button></article>
  </div>
  <article class="workspace-queue"><div class="section-heading"><div><span class="task-kicker">OPEN CASES</span><h2>客户待办</h2></div><button class="btn small secondary" type="button" data-page="home">返回今日</button></div><div id="customer-queue" class="task-list"></div></article>
</section>

<section class="page workspace-hub" id="page-data" hidden>
  <div class="workspace-heading"><div><p class="eyebrow">DATA WORKSPACE</p><h1>数据</h1></div><button class="btn" type="button" data-task="import">导入 POS 数据</button></div>
  <div class="workspace-grid workspace-grid-two">
    <article class="task-card task-card-primary"><span class="task-kicker">EVIDENCE</span><h2>POS 与指标</h2><p>预览 CSV，确认后进入指标计算。</p></article>
    <article class="task-card"><span class="task-kicker">REPORTING</span><h2>日报与连接器</h2><p>查看数据质量和连接器状态。</p><button class="btn secondary" type="button" data-page="control">打开日报</button></article>
  </div>
  <article class="workspace-queue"><div class="section-heading"><div><span class="task-kicker">DATA QUALITY</span><h2>数据状态</h2></div><button class="btn small secondary" type="button" data-page="home">返回今日</button></div><div id="data-queue" class="task-list"></div></article>
</section>

<section class="page workspace-hub" id="page-store" hidden>
  <div class="workspace-heading"><div><p class="eyebrow">STORE WORKSPACE</p><h1>现场</h1></div><button class="btn" type="button" data-page="cashier">开始核验</button></div>
  <div class="workspace-grid workspace-grid-three">
    <article class="task-card task-card-primary"><span class="task-kicker">01 · COUPON</span><h2>核验并保留券</h2><p>不创建付款记录。</p><button class="btn secondary" type="button" data-page="cashier">打开现场核验</button></article>
    <article class="task-card"><span class="task-kicker">02 · POS</span><h2>匹配权威订单</h2><p>仅匹配的 POS 订单计入指标。</p><button class="btn secondary" type="button" data-page="cashier">查看订单匹配</button></article>
    <article class="task-card"><span class="task-kicker">03 · EVENT</span><h2>活动签到</h2><p>仅限已开放活动和已报名会员。</p><button class="btn secondary" type="button" data-page="cashier">登记签到</button></article>
  </div>
</section>

<section class="page workspace-hub" id="page-review" hidden>
  <div class="workspace-heading"><div><p class="eyebrow">REVIEW INBOX</p><h1>待审批</h1></div><button class="btn" type="button" data-page="content">打开内容队列</button></div>
  <article class="workspace-queue review-queue"><div class="section-heading"><div><span class="task-kicker">HUMAN REVIEW</span><h2>审批任务</h2></div></div><div id="review-queue" class="task-list"></div></article>
</section>

<section class="page workspace-hub" id="page-brand" hidden>
  <div class="workspace-heading"><div><p class="eyebrow">BRAND WORKSPACE</p><h1>品牌</h1></div><button class="btn" type="button" data-page="brand-detail">打开品牌资料</button></div>
  <div class="workspace-grid workspace-grid-three">
    <article class="task-card task-card-primary"><span class="task-kicker">01 · FACTS</span><h2>品牌事实</h2><p>来源和适用门店。</p><button class="btn secondary" type="button" data-page="brand-detail">维护品牌事实</button></article>
    <article class="task-card"><span class="task-kicker">02 · MENU</span><h2>菜单与价格</h2><p>沿用审批和最小金额单位。</p><button class="btn secondary" type="button" data-page="brand-detail">维护菜单价格</button></article>
    <article class="task-card"><span class="task-kicker">03 · RIGHTS</span><h2>素材授权</h2><p>登记路径、校验值和授权状态。</p><button class="btn secondary" type="button" data-page="brand-detail">查看素材授权</button></article>
  </div>
  <article class="workspace-queue"><div class="section-heading"><div><span class="task-kicker">SOURCE OF TRUTH</span><h2>品牌资料状态</h2></div><button class="btn small secondary" type="button" data-page="home">返回今日</button></div></article>
</section>
`;
