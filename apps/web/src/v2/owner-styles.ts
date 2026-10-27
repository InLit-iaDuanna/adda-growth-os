/** Workspace module styles (metrics, settings, campus, members, reviews, content, task detail) as they
 * appear inside the conversation's tool cards. The conversation shell itself lives in chat-styles.ts. */
export const ownerCss = `

.page-head{display:flex;justify-content:space-between;align-items:baseline;gap:16px;margin-bottom:14px}
.page-head h2{font-size:14px;font-weight:600}

/* stats */
.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:24px}
.stat{background:var(--white);border:1px solid var(--line);border-radius:var(--r);padding:20px 22px;min-width:0}
.stat-l{font-size:11px;color:var(--ink-4);letter-spacing:.3px;margin-bottom:10px}
.stat-v{font-size:28px;font-weight:700;letter-spacing:-1.5px;line-height:1;overflow-wrap:anywhere}
.stat-v small{font-size:13px;font-weight:400;color:var(--ink-4);letter-spacing:0;margin-left:3px}
.stat-v.na{font-size:16px;font-weight:500;color:var(--ink-4);letter-spacing:0;line-height:1.3}
.stat-d{font-size:11px;margin-top:8px;color:var(--ink-4)}
.stat-d.warn{color:#8a7000}



/* task cards */
.tc{background:var(--white);border:1px solid var(--line);border-radius:var(--r);padding:16px 22px;margin-bottom:8px;display:flex;justify-content:space-between;align-items:flex-start;gap:16px;transition:border-color .1s}
.tc:hover{border-color:var(--ink)}
.tc-b{flex:1;min-width:0}
.tc-t{font-size:13px;font-weight:600;margin-bottom:3px;letter-spacing:-.2px;overflow-wrap:anywhere}
.tc-g{font-size:12px;color:var(--ink-3);margin-bottom:8px;line-height:1.5;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}

/* detail layout */
.detail{display:grid;grid-template-columns:minmax(0,1fr) 280px;gap:20px;align-items:start}
.side{position:sticky;top:72px}

@media(max-width:1000px){.stats{grid-template-columns:repeat(2,minmax(0,1fr))}.detail{grid-template-columns:1fr}.side{position:static}}
@media(max-width:420px){.stats{grid-template-columns:1fr}}
`;
