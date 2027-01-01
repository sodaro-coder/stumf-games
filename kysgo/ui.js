// Every screen: main menu (play, inventory, crates, market, quests, profile, settings), the lobby, the in-match HUD
// (health/armor, money, ammo, weapon slots, radar, round timer with team alive icons, kill feed, buy menu,
// scoreboard, chat, radio, spectating, scope, flash) and the end-of-match screen. Plain DOM, one stylesheet.
// Anything another player typed (names, chat) only ever goes in through textContent / esc().
import { WEAPONS, W_BY_ID, G_BY_ID, GEAR_BY_ID, BUY_MENU, MODES, BOT_LEVELS, RADIO, itemName, itemPrice, forTeam, RANKS, rankOf, RANKED_BOTS, PLACEMENTS, myRegion } from './data.js';
import { CRATES, RARITY, crateOdds, itemInfo, paintSkin, AGENT_BY_ID, KNIFE_BY_ID, ITEM_BY_ID, PASS, PASS2, PASS_TIERS, EMOTE_BY_ID } from './skins.js';
import { MAPS } from './maps.js';
import { ACHIEVEMENTS, LOGIN_PAY } from './achievements.js';
import { SPRAYS, sprayCanvas } from './sprays.js';
import { KITS, playKit } from './musickits.js';
import { WEATHER } from './weather.js';
import { CHAPTERS, MISSIONS, CHARACTERS, SQUAD, STORY_DIFF } from './story.js';
import { thumb, stage, viewer, caseShot } from './thumbs.js';
import { cardInto, cardImage, gradeBadge } from './cards.js';
import { PAD_LAYOUTS, padMap } from './gamepad.js';
import { GFX_UI, GFX_RANGES, GFX_DEFAULTS, isCustomGfx } from './graphics.js';
import { touchLayoutEditor } from './mobile.js';
import { MapEditor, registerCustom, localMaps, deleteLocal, cleanDef } from './mapedit.js';
import * as WAL from './wallet.js';
import { VOICE_PACKS } from './voices.js';
import { ATTACH, slotsFor, optionsFor, gunLevel, xpForLevel, GUN_MAX } from './guns.js';
import { topUp as sdkTopUp } from '../sdk/topup.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// a whole number, whatever was sent: scores, money and rounds come from the match host and are written into the page,
// so anything that is not a number becomes 0 (a host could otherwise send markup in their place)
// where the case reel must stop so the marker sits on the won cell. The cell size is read from the page: phones draw
// smaller cells (108 px, not 130), and the old fixed 138 px step left the marker past the end of the strip there.
export function reelTarget(win, reelW, c0, c1, rnd) {
  const cell = c0 && c1 && c1.offsetLeft > c0.offsetLeft ? c1.offsetLeft - c0.offsetLeft : 138, w = c0 && c0.offsetWidth ? c0.offsetWidth : cell - 8;
  return { cell, target: win * cell - reelW / 2 + w / 2 + (rnd - 0.5) * (w - 30) };
}
export const num = (v) => (Number.isFinite(+v) ? Math.trunc(+v) : 0);
const $ = (sel, root = document) => root.querySelector(sel);
const fmtT = (s) => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

const CSS = `
:root{--o:#f2a33a;--bg:rgba(12,15,20,.86);--bg2:rgba(26,31,40,.92);--line:#2c3442;--t:#e9edf3;--mut:#8f9aab;--ct:#5d9cec;--tt:#e0a83a;--good:#7ed957;--bad:#ff5a5a}
.cs{font:14px/1.35 "Segoe UI",system-ui,sans-serif;color:var(--t);-webkit-user-select:none;user-select:none}
.cs *{box-sizing:border-box}.cs button{font:inherit;color:inherit;cursor:pointer}
.cs-menu{position:fixed;inset:0;z-index:200;display:grid;grid-template-columns:76px 1fr;background:radial-gradient(1200px 700px at 70% 20%,#26303e,#0b0e13 70%)}
.cs-side{background:rgba(0,0,0,.45);display:flex;flex-direction:column;align-items:center;padding:12px 0;gap:6px;border-right:1px solid var(--line)}
.cs-side button{width:60px;height:56px;border:0;border-radius:10px;background:transparent;font-size:10px;font-weight:700;letter-spacing:.04em;color:var(--mut);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px}
.cs-side button b{font-size:20px;line-height:1}.cs-side button.on,.cs-side button:hover{background:rgba(242,163,58,.14);color:var(--o)}
.cs-main{display:flex;flex-direction:column;min-width:0}
.cs-top{display:flex;align-items:center;gap:14px;padding:10px 18px;background:rgba(0,0,0,.35);border-bottom:1px solid var(--line)}
.cs-logo{font:900 22px "Segoe UI",system-ui;letter-spacing:.06em}.cs-logo i{color:var(--o);font-style:normal}
.cs-top .sp{flex:1}.cs-chip{padding:5px 10px;border-radius:999px;background:var(--bg2);border:1px solid var(--line);font-weight:700;white-space:nowrap}
.cs-coin{color:#ffd45a}.cs-lvl{color:#9fd0ff}
.cs-body{flex:1;overflow:auto;padding:18px}
.cs-h{font:800 13px system-ui;letter-spacing:.14em;color:var(--mut);margin:16px 0 8px;text-transform:uppercase}
.cs-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px}
.cs-card{background:var(--bg2);border:1px solid var(--line);border-radius:10px;padding:12px;position:relative}
.cs-card.sel{border-color:var(--o);box-shadow:0 0 0 1px var(--o) inset}
.cs-card.click{cursor:pointer}.cs-card.click:hover{border-color:#4a5568}
.cs-btn{padding:10px 16px;border-radius:8px;border:0;background:var(--o);color:#1a1206 !important;font-weight:800;letter-spacing:.03em}
.cs-btn.alt{background:#2b3442;color:var(--t) !important}.cs-btn.sm{padding:6px 10px;font-size:12px}.cs-btn:disabled{opacity:.45;cursor:default}
.cs-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.cs input,.cs select{background:#0d1117;border:1px solid var(--line);color:var(--t);border-radius:8px;padding:9px 10px;font:inherit}
.cs-mut{color:var(--mut)}.cs-small{font-size:12px}
.cs-rar{height:4px;border-radius:2px;margin-top:6px}
.cs-item canvas{width:100%;height:auto;display:block;border-radius:6px;background:#11161e}
.cs-item .n{font-weight:700;font-size:12px;margin-top:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.cs-item .w{font-size:11px;color:var(--mut)}
.cs-tag{position:absolute;top:8px;right:8px;font-size:10px;font-weight:800;padding:2px 6px;border-radius:4px;background:#000a}
.cs-bar{height:8px;background:#0d1117;border-radius:4px;overflow:hidden}.cs-bar i{display:block;height:100%;background:var(--o)}
.cs-modal{position:fixed;inset:0;z-index:300;background:rgba(0,0,0,.7);display:grid;place-items:center}
.cs-modal>.cs-card{width:min(640px,94vw);max-height:90vh;overflow:auto}
.cs-view{display:block;background:radial-gradient(ellipse at 50% 38%,#3a4352 0%,#1d232c 55%,#0d1015 100%);box-shadow:inset 0 0 0 1px #ffffff14,inset 0 -40px 60px #00000055}
.cs-reel{position:relative;height:150px;overflow:hidden;border-radius:10px;background:#0b0e13;border:1px solid var(--line)}
.cs-reel .strip{position:absolute;left:0;top:10px;display:flex;gap:8px;will-change:transform}
.cs-reel .cell{width:130px;height:130px;background:var(--bg2);border-radius:8px;padding:6px;border-bottom:4px solid}
.cs-reel .cell canvas{width:100%;height:80px}.cs-reel .cell div{font-size:11px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cs-reel .mark{position:absolute;left:50%;top:0;bottom:0;width:2px;background:#ffd45a;box-shadow:0 0 10px #ffd45a}
/* HUD */
.cs-hud{position:fixed;inset:0;z-index:20;pointer-events:none;font:700 16px "Segoe UI",system-ui,sans-serif;color:#fff;text-shadow:0 1px 3px #000}
.cs-hud .stat,.cs-hud .ammo{background:linear-gradient(90deg,rgba(0,0,0,.55),rgba(0,0,0,.15));border-radius:2px;font-weight:700;letter-spacing:.02em}
.cs-hud .slot img{height:18px;vertical-align:middle;margin-right:6px;filter:drop-shadow(0 1px 1px #000)}
.cs-hud .bl{position:absolute;left:14px;bottom:12px;display:flex;gap:16px;align-items:flex-end}
.cs-hud .stat{display:flex;align-items:center;gap:8px;background:rgba(0,0,0,.35);padding:4px 12px 4px 8px;border-radius:4px;font-size:28px;min-width:110px}
.cs-hud .stat small{font-size:12px;opacity:.8}.cs-hud .stat .ic{font-size:20px;opacity:.9}
.cs-hud .stat.low{color:#ff6a5a}
.cs-hud .br{position:absolute;right:14px;bottom:12px;text-align:right}
.cs-hud .ammo{font-size:32px;background:rgba(0,0,0,.35);padding:2px 12px;border-radius:4px;display:inline-block}.cs-hud .ammo small{font-size:16px;opacity:.75}
.cs-hud .slots{margin-bottom:8px;display:flex;flex-direction:column;align-items:flex-end;gap:3px}
.cs-hud .slot{font-size:13px;padding:2px 8px;border-radius:3px;background:rgba(0,0,0,.25);opacity:.55}.cs-hud .slot.on{opacity:1;background:rgba(242,163,58,.35)}
.cs-hud .slot b{color:var(--o);margin-right:6px}
.cs-hud .tl{position:absolute;left:12px;top:12px}
.cs-hud canvas.radar{width:190px;height:190px;border-radius:6px;background:rgba(0,0,0,.45);border:1px solid rgba(255,255,255,.12);display:block}
.cs-hud.story .top,.cs-hud.story .money,.cs-hud.story .buyic{display:none}
.cs-hud .loc{font-size:13px;margin-top:4px;color:#d8e0ea}.cs-hud .money{font-size:20px;color:#7ed957;margin-top:2px}.cs-hud .money.minus{color:#ff6a5a}
.cs-hud .buyic{font-size:12px;color:#ffd45a;margin-top:2px}
.cs-hud.touch canvas.radar{width:100px;height:100px}.cs-hud.touch .tl{left:calc(env(safe-area-inset-left,0px) + 8px);top:6px}
.cs-hud.touch .loc{font-size:11px}.cs-hud.touch .money{font-size:15px}.cs-hud.touch .buyic{display:none}.cs-hud.touch .slots{display:none}
.cs-hud.touch .bl{left:50%;bottom:6px;transform:translateX(-80%);gap:6px}.cs-hud.touch .stat{font-size:17px;min-width:58px;padding:2px 8px 2px 6px}.cs-hud.touch .stat .ic{font-size:13px}
.cs-hud.touch .br{right:auto;left:calc(50% + 74px);bottom:6px}
@media (max-height:520px){.cs-hud.touch .bl{top:38px;bottom:auto;left:50%;transform:translateX(-100%) translateX(-6px)}.cs-hud.touch .br{top:38px;bottom:auto;left:calc(50% + 6px)}}   /* phones in landscape: health and ammo under the score, clear of the thumb buttons */.cs-hud.touch .ammo{font-size:22px}.cs-hud.touch .ammo small{font-size:12px}
.cs-hud.touch .feed{top:54px;right:calc(env(safe-area-inset-right,0px) + 160px)}.cs-hud.touch .feed .kf:nth-child(n+4){display:none}.cs-hud.touch .kf{font-size:11px;padding:2px 6px}.cs-hud.touch .top{top:4px;transform:translateX(-50%) scale(.72);transform-origin:top center}
.cs-hud.touch .banner{font-size:18px;padding:6px 14px}.cs-hud.touch .center{top:16%}
.cs-hud .top{position:absolute;top:8px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:10px}
.cs-hud .team{display:flex;gap:3px}.cs-hud .team i{width:16px;height:22px;border-radius:3px;display:block}
.cs-hud .team i.dead{opacity:.25}
.cs-hud .scoreb{font-size:22px;min-width:34px;text-align:center;padding:2px 6px;border-radius:4px;background:rgba(0,0,0,.45)}
.cs-hud .timer{font-size:22px;background:rgba(0,0,0,.55);padding:2px 12px;border-radius:4px;min-width:74px;text-align:center}
.cs-hud .timer.bomb{color:#ff4a3a;animation:csblink 1s infinite}
@keyframes csblink{50%{opacity:.35}}
.cs-hud .feed{position:absolute;right:12px;top:12px;display:flex;flex-direction:column;align-items:flex-end;gap:4px}
.cs-hud .kf{font-size:13px;padding:4px 8px;background:rgba(0,0,0,.55);border-radius:3px;display:flex;gap:6px;align-items:center}
.cs-hud .kf.mine{border:2px solid #d33}.cs-hud .kf .wpn{color:#ddd;font-size:11px;padding:0 4px}
.cs-hud .center{position:absolute;left:0;right:0;top:22%;text-align:center}
.cs-hud .banner{display:inline-block;padding:10px 24px;background:rgba(0,0,0,.6);border-radius:4px;font-size:26px;letter-spacing:.04em}
.cs-hud .banner small{display:block;font-size:14px;opacity:.85}
.cs-hud .prog{position:absolute;left:50%;top:62%;transform:translateX(-50%);width:260px;text-align:center;font-size:13px}
.cs-hud .prog .cs-bar{height:10px;margin-top:4px}
.cs-hud .hint{position:absolute;left:50%;bottom:110px;transform:translateX(-50%);font-size:14px;background:rgba(0,0,0,.45);padding:4px 10px;border-radius:4px}
.cs-hud .spec{position:absolute;left:50%;bottom:24px;transform:translateX(-50%);font-size:16px;background:rgba(0,0,0,.55);padding:6px 16px;border-radius:4px}
.cs-hud .chat{position:absolute;left:14px;bottom:120px;width:min(420px,60vw);font-size:13px;display:flex;flex-direction:column;gap:2px}
.cs-hud .chat div{background:rgba(0,0,0,.35);padding:2px 6px;border-radius:3px}
.cs-hud .dmgdir{position:absolute;left:50%;top:50%;width:180px;height:180px;margin:-90px;border-radius:50%;border-top:6px solid rgba(255,40,40,.8);opacity:0;transition:opacity .5s}
.cs-xh{position:absolute;left:50%;top:50%;width:0;height:0}.cs-hm{position:fixed;left:50%;top:50%;width:0;height:0;pointer-events:none;z-index:31;opacity:0}.cs-hm i{position:absolute;width:11px;height:2px;background:#fff;box-shadow:0 0 2px #000;left:-5.5px;top:-1px}.cs-hm i:nth-child(1){transform:rotate(45deg) translateX(-12px)}.cs-hm i:nth-child(2){transform:rotate(135deg) translateX(-12px)}.cs-hm i:nth-child(3){transform:rotate(225deg) translateX(-12px)}.cs-hm i:nth-child(4){transform:rotate(315deg) translateX(-12px)}.cs-hm.head i{background:#ffd54a}.cs-hm.kill i{background:#ff3b3b;width:14px}.cs-hm.on{animation:csHm .26s ease-out}@keyframes csHm{0%{opacity:1;transform:scale(1.35)}35%{opacity:1;transform:scale(1)}100%{opacity:0;transform:scale(.9)}}.cs-xh i{position:absolute;background:var(--xc,#5f5);box-shadow:0 0 0 1px rgba(0,0,0,var(--xo,.6))}
.cs-scope{position:fixed;inset:0;z-index:19;pointer-events:none;display:none;background:radial-gradient(circle at 50% 50%,transparent 0,transparent 34vh,#000 34.2vh)}
.cs-scope.ret:before,.cs-scope.ret:after{display:none}
.cs-ads{position:fixed;inset:0;z-index:18;pointer-events:none;display:none}
.cs-ads .dot{position:absolute;left:50%;top:50%;width:6px;height:6px;margin:-3px 0 0 -3px;border-radius:50%;background:#ff2a2a;box-shadow:0 0 6px 2px rgba(255,40,40,.7)}
.cs-ads .holo{position:absolute;left:50%;top:50%;width:10vh;height:10vh;transform:translate(-50%,-50%);filter:drop-shadow(0 0 3px rgba(255,50,50,.8))}
.cs-ads.reddot{background:radial-gradient(circle at 50% 50%,rgba(120,180,255,.04) 0,rgba(120,180,255,.06) 24vh,rgba(10,12,14,.85) 25.5vh,rgba(22,24,28,.97) 30vh,rgba(10,12,14,.9) 33vh,transparent 36vh)}
.cs-ads.reddot::after{content:'';position:absolute;left:50%;top:50%;width:52vh;height:52vh;transform:translate(-50%,-50%);border-radius:50%;box-shadow:inset 0 0 6vh rgba(0,0,0,.45)}
.cs-ads.holo::before{content:'';position:absolute;left:50%;top:48%;width:64vh;height:42vh;transform:translate(-50%,-50%);border:4.5vh solid rgba(20,22,26,.96);border-radius:2.5vh;box-shadow:0 0 0 1px rgba(255,255,255,.08),inset 0 0 5vh rgba(80,140,255,.12)}
.cs-ads.acog{background:radial-gradient(circle at 50% 50%,transparent 0,transparent 31vh,rgba(0,0,0,.55) 33vh,rgba(0,0,0,.94) 35vh)}
.cs-ads .chev{position:absolute;left:50%;top:50%;width:34vh;height:34vh;transform:translate(-50%,-50%)}
.cs-scope:before,.cs-scope:after{content:"";position:absolute;background:#000}.cs-scope:before{left:0;right:0;top:50%;height:1px}.cs-scope:after{top:0;bottom:0;left:50%;width:1px}
.cs-flash{position:fixed;inset:0;z-index:25;background:#fff;pointer-events:none;opacity:0}
.cs-hurt{position:fixed;inset:0;z-index:18;pointer-events:none;background:radial-gradient(transparent 55%,rgba(200,0,0,.55));opacity:0;transition:opacity .25s}
.cs-panel{position:fixed;z-index:120;left:50%;top:50%;transform:translate(-50%,-50%);background:var(--bg);border:1px solid var(--line);border-radius:10px;padding:14px;pointer-events:auto;max-width:96vw;max-height:92vh;overflow:auto}
.cs-buy{width:min(900px,96vw)}.cs-buy .cats{display:grid;grid-template-columns:repeat(6,1fr);gap:8px}
.cs-buy .cat h4{margin:0 0 6px;font-size:12px;letter-spacing:.1em;color:var(--mut);text-transform:uppercase}
.cs-buy .it{display:flex;justify-content:space-between;gap:6px;width:100%;text-align:left;background:var(--bg2);border:1px solid var(--line);border-radius:6px;padding:6px 8px;margin-bottom:4px;font-size:12px}
.cs-buy .it:hover{border-color:var(--o)}.cs-buy .it.no{opacity:.4}.cs-buy .it .p{color:#7ed957}.cs-buy .it .k{color:var(--o);margin-right:4px}
.cs-sb{width:min(860px,96vw)}.cs-sb table{width:100%;border-collapse:collapse;font-size:13px}.cs-sb td,.cs-sb th{padding:5px 8px;text-align:left}
.cs-sb tr.CT td{background:rgba(93,156,236,.12)}.cs-sb tr.T td{background:rgba(224,168,58,.12)}.cs-sb tr.dead td{opacity:.5}.cs-sb tr.me td{background:rgba(255,255,255,.1)}
.cs-sb .hist{display:flex;gap:2px;margin:8px 0}.cs-sb .hist i{width:14px;height:14px;border-radius:2px;display:block;font-size:9px;text-align:center;font-style:normal}
.cs-radio{position:fixed;left:14px;top:40%;z-index:121;background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:10px;font-size:13px}
.cs-chatin{position:fixed;left:14px;bottom:90px;z-index:122;width:min(420px,80vw)}
@media (max-width:700px){.cs-menu{grid-template-columns:1fr;grid-template-rows:1fr auto}.cs-side{flex-direction:row;order:2;justify-content:space-around;padding:4px}.cs-side button{width:52px;height:48px}
 .cs-hud canvas.radar{width:120px;height:120px}.cs-buy .cats{grid-template-columns:repeat(2,1fr)}.cs-hud .stat{font-size:20px;min-width:80px}.cs-hud .ammo{font-size:22px}}
`;

// the CS-style menu skin: slate panels, thin borders, uppercase condensed labels, rarity-glow item tiles
const MENU_CSS = `
.cs{font-family:"Segoe UI","Roboto","Helvetica Neue",Arial,sans-serif;letter-spacing:.01em}
.cs-menu{display:block;background:#14171c}
.cs-stage{position:absolute;inset:0;width:100%;height:100%;display:block}
.cs-vig{position:absolute;inset:0;pointer-events:none;background:linear-gradient(90deg,rgba(12,14,18,.92) 0,rgba(12,14,18,.55) 38%,rgba(12,14,18,0) 62%),linear-gradient(0deg,rgba(12,14,18,.85),rgba(12,14,18,0) 30%)}
.cs-topnav{position:absolute;left:0;right:0;top:0;height:60px;display:flex;align-items:stretch;background:linear-gradient(180deg,rgba(20,23,28,.97),rgba(20,23,28,.88));border-bottom:1px solid #2e343d;z-index:3}
.cs-brand{display:flex;align-items:center;padding:0 22px;font:900 24px "Segoe UI",system-ui;letter-spacing:.12em;border-right:1px solid #2e343d}.cs-brand i{color:#f2a33a;font-style:normal}
.cs-nav{display:flex;flex:1;min-width:0;overflow-x:auto;overflow-y:hidden;scrollbar-width:none}.cs-nav::-webkit-scrollbar{display:none}.cs-nav button{flex:none}.cs-nav button{border:0;background:transparent;color:#8d97a5;padding:0 18px;font:700 12px "Segoe UI",system-ui;letter-spacing:.16em;text-transform:uppercase;display:flex;align-items:center;gap:8px;border-bottom:3px solid transparent}
.cs-nav button:hover{color:#e6eaf0;background:rgba(255,255,255,.03)}.cs-nav button.on{color:#fff;border-bottom-color:#f2a33a;background:rgba(242,163,58,.06)}
.cs-nav svg{width:18px;height:18px;fill:currentColor}
.cs-acct{margin-left:auto;display:flex;align-items:center;gap:10px;padding:0 14px}
.cs-rank{display:flex;align-items:center;gap:8px;padding:4px 10px 4px 4px;border:1px solid #2e343d;border-radius:3px;background:#1b1f25}
.cs-rank b{width:30px;height:30px;border-radius:50%;display:grid;place-items:center;background:radial-gradient(circle at 30% 30%,#7ab8ff,#2a5aa8);font:800 13px system-ui;color:#fff}
.cs-rank .xp{width:84px;height:4px;background:#0d1015;border-radius:2px;overflow:hidden}.cs-rank .xp i{display:block;height:100%;background:#7ab8ff}
.cs-coinbox{font:700 15px system-ui;color:#ffd45a;padding:6px 12px;white-space:nowrap;border:1px solid #2e343d;border-radius:3px;background:#1b1f25}
.cs-ibtn{width:36px;height:36px;border:1px solid #2e343d;border-radius:3px;background:#1b1f25;color:#c8d0da}
.cs-page{position:absolute;top:60px;left:0;right:0;bottom:0;overflow:auto;padding:22px 26px;z-index:2}
.cs-page.solid{background:rgba(16,19,23,.96)}
.cs-home{display:grid;grid-template-columns:minmax(300px,420px) 1fr 320px;gap:22px;height:100%;pointer-events:none}.cs-home>*{pointer-events:auto}
.cs-hero h1{font:900 54px/1 "Segoe UI",system-ui;letter-spacing:.06em;margin:28px 0 6px}.cs-hero h1 i{color:#f2a33a;font-style:normal}
.cs-hero .sub{color:#9aa4b2;font-size:15px;margin-bottom:26px}
.cs-go{display:inline-flex;align-items:center;gap:12px;padding:16px 34px;border:0;border-radius:3px;background:linear-gradient(180deg,#76b13a,#4f8a22);color:#fff !important;font:900 20px "Segoe UI",system-ui;letter-spacing:.14em;box-shadow:0 6px 24px rgba(80,140,40,.35);cursor:pointer}
.cs-go:hover{filter:brightness(1.08)}.cs-go:disabled{filter:grayscale(1);opacity:.6}
.cs-panel2{background:rgba(22,26,32,.92);border:1px solid #2e343d;border-radius:3px;margin-bottom:12px}
.cs-panel2 h3{margin:0;padding:10px 14px;font:800 11px system-ui;letter-spacing:.18em;text-transform:uppercase;color:#8d97a5;border-bottom:1px solid #2e343d;background:rgba(255,255,255,.02)}
.cs-panel2 .bd{padding:12px 14px}
.cs-sec{font:800 11px system-ui;letter-spacing:.2em;text-transform:uppercase;color:#8d97a5;margin:18px 0 10px}
.cs-tabs{display:flex;flex-wrap:wrap;gap:2px;border-bottom:1px solid #2e343d;margin-bottom:16px}.cs-tabs button{border:0;background:transparent;color:#8d97a5;padding:12px 18px;font:800 12px system-ui;letter-spacing:.14em;text-transform:uppercase;border-bottom:3px solid transparent}
.cs-tabs button.on{color:#fff;border-bottom-color:#f2a33a}
.cs-maps{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}
.cs-map{position:relative;border:1px solid #2e343d;border-radius:3px;overflow:hidden;cursor:pointer;background:#0f1216}
.cs-map canvas{display:block;width:100%;height:130px}.cs-map .nm{position:absolute;left:0;right:0;bottom:0;padding:22px 12px 9px;background:linear-gradient(0deg,rgba(0,0,0,.9),transparent);font:800 14px system-ui;letter-spacing:.06em}
.cs-map .nm small{display:block;font:600 11px system-ui;color:#9aa4b2;letter-spacing:.02em}.cs-map.on{outline:2px solid #f2a33a}.cs-map .ck{position:absolute;top:8px;right:8px;width:20px;height:20px;border-radius:2px;border:2px solid #fff8;background:#0008}.cs-map.on .ck{background:#f2a33a;border-color:#f2a33a}
.cs-seg{display:inline-flex;border:1px solid #2e343d;border-radius:3px;overflow:hidden}.cs-seg button{border:0;background:#1b1f25;color:#9aa4b2;padding:8px 14px;font:700 12px system-ui;letter-spacing:.08em}.cs-seg button.on{background:#f2a33a;color:#1a1206}
.cs-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(176px,1fr));gap:10px}
.cs-tile{position:relative;background:#1d2128;border:1px solid #2a3038;border-radius:2px;cursor:pointer;overflow:hidden;transition:transform .08s}
.cs-tile:hover{transform:translateY(-2px);border-color:#4a5462}
.cs-tile.mythic{border-color:var(--rc);animation:csMyth 2.4s ease-in-out infinite}.cs-tile.mythic .img{position:relative;overflow:hidden}
.cs-tile.mythic .img::after{content:'';position:absolute;inset:0;background:linear-gradient(105deg,transparent 35%,rgba(255,255,255,.22) 50%,transparent 65%);animation:csSweep 3s linear infinite;pointer-events:none}
@keyframes csMyth{0%,100%{box-shadow:0 0 6px 1px var(--rc)}50%{box-shadow:0 0 18px 5px var(--rc)}}@keyframes csSweep{0%{transform:translateX(-100%)}100%{transform:translateX(100%)}}
@media (max-width:760px){.cs-story,.cs-cols{grid-template-columns:1fr!important}}   /* two-column pages stack on a phone (Play, Friends, Guns and the case view had fixed columns and overlapped) */
@media (prefers-reduced-motion:reduce){.cs-tile.mythic,.cs-tile.mythic .img::after{animation:none}}
.cs-tile .img{height:96px;display:grid;place-items:center;background:radial-gradient(ellipse at 50% 60%,var(--rc,#3d7dff)33 0,transparent 70%),linear-gradient(180deg,#2a3039,#1d2128)}
.cs-tile canvas{width:100%;height:96px;display:block}
.cs-tile .tx{padding:7px 9px 9px;border-top:1px solid #2a3038}.cs-tile .w{font:600 11px system-ui;color:#9aa4b2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cs-tile .n{font:700 13px system-ui;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.cs-tile .rb{position:absolute;left:0;right:0;bottom:0;height:3px;background:var(--rc)}
.cs-tile .st{position:absolute;top:6px;left:7px;font:800 10px system-ui;color:#cf6a32;letter-spacing:.06em}.cs-tile .eq{position:absolute;top:6px;right:7px;font:800 10px system-ui;color:#f2a33a}
.cs-tile .pr{font:700 12px system-ui;color:#ffd45a;margin-top:2px}
.cs-case{position:relative;background:linear-gradient(180deg,#232831,#1a1e24);border:1px solid #2e343d;border-radius:2px;cursor:pointer;padding:12px;text-align:center}
.cs-case:hover{border-color:#f2a33a}.cs-case canvas{width:100%;height:110px;display:block}.cs-case b{display:block;font:800 13px system-ui;margin-top:6px;letter-spacing:.04em}.cs-case span{font:700 12px system-ui;color:#ffd45a}
.cs-modal{background:rgba(6,8,10,.82);backdrop-filter:blur(3px)}
.cs-modal>.cs-card{background:#1a1e24;border:1px solid #2e343d;border-radius:3px}
.cs-btn{border-radius:2px;letter-spacing:.08em;text-transform:uppercase;font-size:12px}
.cs-card{border-radius:3px;background:rgba(26,30,36,.94);border-color:#2e343d}
@media (max-width:900px){.cs-home{grid-template-columns:1fr}.cs-home .cs-side2{display:none}.cs-nav button span{display:none}.cs-brand{font-size:18px;padding:0 12px}}
@media (max-width:760px){
  .cs-topnav{height:50px}.cs-page{top:50px;bottom:calc(60px + env(safe-area-inset-bottom,0px));padding:14px 12px}
  .cs-nav{position:fixed;left:0;right:0;bottom:0;height:calc(60px + env(safe-area-inset-bottom,0px));padding-bottom:env(safe-area-inset-bottom,0px);background:#14171c;border-top:1px solid #2e343d;overflow-x:auto;overflow-y:hidden;-webkit-overflow-scrolling:touch;z-index:5;scrollbar-width:none}
  .cs-nav::-webkit-scrollbar{display:none}
  .cs-menu .cs-nav button{flex:0 0 66px;flex-direction:column;justify-content:center;gap:3px;padding:0;font-size:9px;letter-spacing:.04em;border-bottom:0;border-top:3px solid transparent}
  .cs-menu .cs-nav button span{display:block}.cs-menu .cs-nav button.on{border-top-color:#f2a33a}.cs-nav svg{width:20px;height:20px}
  .cs-rank,.cs-ibtn{display:none}.cs-acct{gap:6px;padding:0 8px}.cs-coinbox{padding:4px 8px;font-size:13px}
  .cs-tabs{overflow-x:auto;scrollbar-width:none}.cs-tabs button{flex:0 0 auto;padding:10px 12px}
  .cs-menu input,.cs-menu select{font-size:16px}
  .cs-hero h1{font-size:48px}.cs-go{width:100%}
  .cs-menu #pGo{position:fixed;left:12px;right:12px;bottom:calc(70px + env(safe-area-inset-bottom,0px));width:auto;z-index:6;box-shadow:0 6px 24px rgba(0,0,0,.6)}
  .cs-page{padding-bottom:80px}
}
@media (pointer:coarse) and (max-height:500px) and (min-width:761px){.cs-menu #pGo{position:fixed;right:16px;bottom:14px;width:220px;z-index:6;box-shadow:0 6px 24px rgba(0,0,0,.6)}.cs-topnav{height:50px}.cs-page{top:50px}}
@media (orientation:landscape) and (max-height:500px){.cs-menu #pGo{position:fixed;left:auto;right:calc(env(safe-area-inset-right,0px) + 14px);bottom:calc(env(safe-area-inset-bottom,0px) + 12px);width:190px;min-height:46px;z-index:6;box-shadow:0 6px 24px rgba(0,0,0,.6)}.cs-menu .cs-page{padding-bottom:76px}}   /* phones sideways: GO sits in the corner, not across the map cards */
.cs-acctf{flex-wrap:wrap}.cs-acctf input{flex:1 1 200px;min-width:0}
.cs-signup{margin-top:16px;max-width:380px;padding:14px;border:1px solid #f2a33a;border-radius:4px;background:rgba(242,163,58,.08)}

/* Responsive UI pass: consistent sizing, safe-area support, and layouts that adapt to the actual viewport. */
.cs-menu{width:100%;height:100vh;height:100dvh;min-width:0;overflow:hidden;isolation:isolate}
.cs-menu,.cs-menu *{min-width:0}
.cs-topnav{padding-left:clamp(0px,1vw,16px);padding-right:clamp(0px,1vw,16px);gap:clamp(4px,.8vw,12px)}
.cs-brand{flex:0 0 auto;white-space:nowrap;padding-inline:clamp(10px,1.4vw,22px);font-size:clamp(17px,1.5vw,24px)}
.cs-nav{overscroll-behavior-x:contain;scroll-behavior:smooth}
.cs-nav button{padding-inline:clamp(8px,1.15vw,18px);white-space:nowrap}
.cs-acct{flex:0 0 auto;gap:clamp(4px,.7vw,10px);padding-inline:clamp(4px,1vw,14px)}
.cs-page{overscroll-behavior:contain;scrollbar-gutter:stable;overflow-x:hidden;padding:clamp(12px,1.6vw,26px)}
.cs-page>*{max-width:100%}
.cs-home{min-height:100%;height:auto;grid-template-columns:minmax(240px,.9fr) minmax(260px,1.5fr) minmax(220px,.8fr);align-items:center;gap:clamp(12px,1.6vw,22px)}
.cs-home>*{min-width:0}
.cs-hero h1{font-size:clamp(34px,4vw,54px);line-height:1.02;overflow-wrap:anywhere}
.cs-panel,.cs-modal>.cs-card{width:min(760px,calc(100vw - 32px));max-width:calc(100vw - 32px);max-height:calc(100dvh - 32px);overflow:auto;overscroll-behavior:contain}
.cs-buy{width:min(1100px,calc(100vw - 32px))}
.cs-buy .cats{grid-template-columns:repeat(3,minmax(0,1fr))}
.cs-sb{width:min(900px,calc(100vw - 32px));overflow:auto}
.cs-sb table{min-width:520px}
.cs-hud{padding-left:env(safe-area-inset-left,0px);padding-right:env(safe-area-inset-right,0px);padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}
.cs-hud canvas.radar{width:clamp(88px,13vw,190px);height:clamp(88px,13vw,190px)}
.cs-hud .stat{font-size:clamp(17px,2vw,28px);min-width:clamp(66px,8vw,110px)}
.cs-hud .ammo{font-size:clamp(21px,2.4vw,32px)}
.cs-hud .top{max-width:calc(100vw - 24px);gap:clamp(4px,.8vw,10px)}
.cs-hud .feed{max-width:min(38vw,420px)}
.cs-hud .kf{max-width:100%;overflow-wrap:anywhere}
.cs-panel{left:50%;top:50%;transform:translate(-50%,-50%);margin:0}
.cs input,.cs select,.cs textarea,.cs button{max-width:100%}
.cs button:focus-visible,.cs input:focus-visible,.cs select:focus-visible,.cs textarea:focus-visible{outline:2px solid #f2a33a;outline-offset:2px}
@media (min-width:1200px) and (min-height:700px){
 .cs-topnav{height:clamp(60px,7vh,76px)}
 .cs-page{top:clamp(60px,7vh,76px)}
 .cs-home{max-height:100%;padding-block:clamp(0px,2vh,28px)}
}
@media (max-width:1100px){
 .cs-home{grid-template-columns:minmax(220px,.85fr) minmax(240px,1.15fr)}
 .cs-home .cs-side2{display:none}
 .cs-nav button{padding-inline:10px;letter-spacing:.08em}
 .cs-brand{letter-spacing:.08em}
 .cs-rank{display:none}
}
@media (max-width:760px){
 .cs-menu{height:100vh;height:100dvh}
 .cs-topnav{left:0;right:0;height:54px;padding-left:env(safe-area-inset-left,0px);padding-right:env(safe-area-inset-right,0px);gap:4px}
 .cs-brand{padding-inline:10px;font-size:clamp(15px,4vw,19px);letter-spacing:.06em}
 .cs-acct{margin-left:auto;gap:4px;padding-inline:4px}
 .cs-acct #mTop{font-size:10px;padding:6px 7px;letter-spacing:0}
 .cs-acct #mCoins{font-size:11px;padding:6px 7px}
 .cs-nav{bottom:0}
 .cs-page{top:54px;bottom:calc(60px + env(safe-area-inset-bottom,0px));padding:12px;padding-bottom:calc(18px + env(safe-area-inset-bottom,0px))}
 .cs-home{display:grid;grid-template-columns:minmax(0,1fr);height:auto;min-height:100%;gap:14px;align-content:start}
 .cs-hero h1{font-size:clamp(34px,9vw,48px);margin-top:10px}
 .cs-hero .sub{margin-bottom:16px;font-size:14px}
 .cs-go{justify-content:center;padding:14px 18px;font-size:16px}
 .cs-grid,.cs-tiles,.cs-maps{grid-template-columns:repeat(auto-fit,minmax(min(150px,100%),1fr));gap:8px}
 .cs-buy{width:calc(100vw - 20px);max-width:calc(100vw - 20px);padding:12px}
 .cs-buy .cats{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
 .cs-panel{width:calc(100vw - 20px);max-width:calc(100vw - 20px);max-height:calc(100dvh - 20px);padding:12px}
 .cs-modal{padding:10px}
 .cs-modal>.cs-card{width:100%;max-width:100%;max-height:calc(100dvh - 20px)}
 .cs-sb{width:calc(100vw - 20px)}
 .cs-hud .tl{left:calc(env(safe-area-inset-left,0px) + 8px);top:calc(env(safe-area-inset-top,0px) + 8px)}
 .cs-hud .feed{right:calc(env(safe-area-inset-right,0px) + 8px);top:calc(env(safe-area-inset-top,0px) + 8px);max-width:44vw}
 .cs-hud .chat{left:calc(env(safe-area-inset-left,0px) + 8px);width:min(68vw,360px)}
}
@media (max-width:420px){
 .cs-brand{font-size:14px;padding-inline:7px}
 .cs-acct #mTop{font-size:9px;padding:5px}
 .cs-acct #mCoins{font-size:10px;padding:5px}
 .cs-menu .cs-nav button{flex-basis:58px}
 .cs-menu .cs-nav button span{font-size:8px}
 .cs-buy .cats{grid-template-columns:minmax(0,1fr)}
 .cs-hud .team i{width:11px;height:16px}
 .cs-hud .timer{font-size:16px;min-width:54px;padding-inline:6px}
 .cs-hud .scoreb{font-size:16px;min-width:24px;padding-inline:3px}
}
@media (max-height:620px) and (min-width:761px){
 .cs-topnav{height:48px}
 .cs-page{top:48px;padding:12px 18px}
 .cs-home{align-items:start}
 .cs-hero h1{font-size:clamp(30px,5vh,44px);margin-top:12px}
 .cs-panel{max-height:calc(100dvh - 16px)}
 .cs-hud canvas.radar{width:clamp(72px,16vh,128px);height:clamp(72px,16vh,128px)}
 .cs-hud .bl,.cs-hud .br{bottom:8px}
}
@media (orientation:landscape) and (max-height:500px){
 .cs-topnav{height:42px}
 .cs-page{top:42px;padding:8px 12px}
 .cs-menu .cs-nav button{padding-inline:8px;font-size:10px}
 .cs-menu .cs-brand{font-size:16px}
 .cs-page{bottom:0}
 .cs-menu .cs-nav{position:static;height:auto;padding:0;background:transparent;border:0}
 .cs-menu .cs-nav button span{display:inline}
 .cs-menu .cs-nav button{flex-direction:row;flex:0 0 auto}
 .cs-home{grid-template-columns:minmax(190px,.8fr) minmax(220px,1.2fr);gap:10px}
}
@media (prefers-reduced-motion:reduce){
 .cs-nav{scroll-behavior:auto}
 .cs-tile,.cs-tile:hover{transition:none;transform:none}
}

/* Visual consistency pass: clearer hierarchy, restrained depth, accessible states, and predictable control sizing. */
.cs{--surface:#171c23;--surface-raised:#202631;--surface-hover:#272f3b;--stroke:#343d4b;--focus:#ffc36b;color-scheme:dark}
.cs-menu{background:#101318}
.cs-topnav{background:rgba(18,22,28,.94);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);border-bottom-color:rgba(255,255,255,.09)}
.cs-brand{border-right-color:rgba(255,255,255,.08)}
.cs-nav button{transition:background-color .16s ease,color .16s ease,border-color .16s ease}
.cs-nav button.on{box-shadow:inset 0 -1px 0 rgba(242,163,58,.18)}
.cs-coinbox,.cs-rank,.cs-ibtn{border-color:rgba(255,255,255,.1);box-shadow:0 2px 10px #0002}
.cs-page{scrollbar-color:#46505e #15191f;scrollbar-width:thin}
.cs-page::-webkit-scrollbar,.cs-panel::-webkit-scrollbar,.cs-modal>.cs-card::-webkit-scrollbar{width:10px;height:10px}
.cs-page::-webkit-scrollbar-thumb,.cs-panel::-webkit-scrollbar-thumb,.cs-modal>.cs-card::-webkit-scrollbar-thumb{background:#46505e;border:3px solid #15191f;border-radius:10px}
.cs-page::-webkit-scrollbar-track,.cs-panel::-webkit-scrollbar-track{background:#15191f}
.cs-btn,.cs-go,.cs-menu button,.cs-menu select,.cs-menu input{transition:background-color .16s ease,border-color .16s ease,box-shadow .16s ease,filter .16s ease}
.cs-btn{min-height:38px;display:inline-flex;align-items:center;justify-content:center;gap:8px;border:1px solid transparent}
.cs-btn:not(:disabled):hover{filter:brightness(1.08);box-shadow:0 4px 14px #0003}
.cs-btn:active:not(:disabled){transform:translateY(1px)}
.cs-btn.alt{border-color:rgba(255,255,255,.08);background:#252c36}
.cs-menu input,.cs-menu select,.cs input,.cs select,.cs textarea{min-height:40px;border-color:#384252;background:#11151b;transition:border-color .16s ease,box-shadow .16s ease}
.cs-menu input:hover,.cs-menu select:hover,.cs input:hover,.cs select:hover,.cs textarea:hover{border-color:#566273}
.cs-menu input:focus-visible,.cs-menu select:focus-visible,.cs input:focus-visible,.cs select:focus-visible,.cs textarea:focus-visible{outline:0;border-color:var(--focus);box-shadow:0 0 0 3px #ffc36b26}
.cs-card,.cs-panel,.cs-panel2,.cs-tile,.cs-map,.cs-case{box-shadow:0 8px 24px rgba(0,0,0,.14)}
.cs-card,.cs-panel2{background:linear-gradient(180deg,rgba(30,36,45,.96),rgba(22,27,34,.96));border-color:rgba(255,255,255,.09)}
.cs-panel{border-color:rgba(255,255,255,.13);box-shadow:0 24px 80px #0009,0 2px 10px #0004}
.cs-panel2 h3{background:rgba(255,255,255,.025);border-bottom-color:rgba(255,255,255,.08)}
.cs-tile,.cs-map,.cs-case{border-color:rgba(255,255,255,.1);transition:border-color .16s ease,transform .16s ease,box-shadow .16s ease}
.cs-tile:hover,.cs-map:hover,.cs-case:hover{border-color:#657184;box-shadow:0 10px 26px #0004}
.cs-map.on{outline:2px solid #f2a33a;outline-offset:-2px;box-shadow:0 0 0 3px #f2a33a20}
.cs-tabs button,.cs-seg button{transition:background-color .16s ease,color .16s ease,border-color .16s ease}
.cs-tabs button:hover{color:#fff;background:rgba(255,255,255,.035)}
.cs-seg{border-color:rgba(255,255,255,.13)}
.cs-modal{backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}
.cs-modal>.cs-card{box-shadow:0 24px 90px #000b}
.cs-hud .stat,.cs-hud .ammo,.cs-hud .timer,.cs-hud .scoreb{backdrop-filter:blur(5px);-webkit-backdrop-filter:blur(5px)}
.cs-hud .hint,.cs-hud .spec,.cs-hud .kf{border:1px solid rgba(255,255,255,.1);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}
.cs-hud .banner{max-width:calc(100vw - 24px);overflow-wrap:anywhere;border:1px solid rgba(255,255,255,.12);box-shadow:0 10px 32px #0003}
.cs button:disabled,.cs input:disabled,.cs select:disabled{cursor:not-allowed;opacity:.48}
.cs button:focus-visible{outline:2px solid var(--focus);outline-offset:2px}
@media(prefers-reduced-motion:reduce){.cs *, .cs *::before, .cs *::after{scroll-behavior:auto!important;animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}}


/* launch screen: hero type, raised cards, touch HUD (the 3D agent stays visible behind the home page) */
.cs-hero{position:relative;padding:clamp(12px,2vw,28px) 0}
.cs-hero h1,.cs-hero .title{font-size:clamp(40px,4.6vw,76px);line-height:.94;letter-spacing:-.02em;white-space:nowrap;font-weight:950;text-wrap:balance;text-shadow:0 6px 30px #0008}
.cs-hero p,.cs-hero .sub{max-width:570px;font-size:clamp(15px,1.65vw,22px);line-height:1.55;color:#b5c0cf}
.cs-hero .cs-btn{min-height:58px;min-width:min(260px,100%);padding:16px 28px;font-size:clamp(15px,1.5vw,20px);letter-spacing:.12em;text-transform:uppercase;background:linear-gradient(180deg,#78bd3d,#4b8526);color:#fff!important;border:1px solid #a4e36b70;box-shadow:0 10px 30px #0005,inset 0 1px #ffffff45}
.cs-hero .cs-btn:hover{filter:brightness(1.12);transform:translateY(-1px)}
.cs-hero .cs-go,.cs-hero .cs-btn{display:flex;width:min(300px,100%);min-width:0;justify-content:center;box-sizing:border-box}
.cs-home .cs-card,.cs-home .cs-panel2{background:linear-gradient(145deg,#1b222dF2,#10151df2);border-color:#ffffff18;box-shadow:0 18px 48px #0004}
.cs-view{background:radial-gradient(ellipse at 50% 34%,#596371 0%,#262e39 46%,#0d1118 100%);box-shadow:inset 0 0 0 1px #ffffff18,inset 0 -50px 80px #0008}
.cs-item canvas{background:radial-gradient(ellipse at 50% 35%,#384250,#10151c 75%);border:1px solid #ffffff10;box-shadow:inset 0 0 35px #0005}
.cs-item .n{font-size:13px;letter-spacing:.01em}.cs-item .w{font-size:11px;letter-spacing:.03em}
.cs-item{min-width:0}
.cs-modal{padding:clamp(8px,2vw,24px)}
.cs-modal>.cs-card{width:min(760px,96vw);max-height:min(88dvh,900px);overscroll-behavior:contain}
.cs-panel{max-width:calc(100vw - 24px);max-height:calc(100dvh - 24px);overflow:auto;overscroll-behavior:contain}
.cs-grid{grid-template-columns:repeat(auto-fit,minmax(min(170px,100%),1fr))}
.cs-reel{max-width:100%}
@media(max-width:900px){
 .cs-chip{font-size:12px;padding:5px 8px}
 .cs-hero h1,.cs-hero .title{font-size:clamp(38px,8vw,68px)}
}
@media(max-width:600px){
 .cs-chip{font-size:11px;padding:4px 7px}
 .cs-hero h1,.cs-hero .title{font-size:clamp(38px,12vw,58px);line-height:.96}
 .cs-hero p,.cs-hero .sub{font-size:15px;line-height:1.45}
 .cs-hero .cs-btn{width:100%;min-height:52px}
 .cs-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
 .cs-card{padding:9px;min-width:0}
 .cs-modal{place-items:end center;padding:8px 8px calc(8px + env(safe-area-inset-bottom,0px))}
 .cs-modal>.cs-card{width:100%;max-height:86dvh;border-radius:14px}
 .cs-panel{transform:none!important;left:8px!important;right:8px!important;top:calc(env(safe-area-inset-top,0px) + 8px)!important;bottom:calc(env(safe-area-inset-bottom,0px) + 8px)!important;width:auto!important;min-width:0!important;max-width:none;max-height:none;overflow:auto}
 .cs-panel>div{min-width:0!important;width:100%}
 .cs-reel{height:126px}.cs-reel .cell{width:108px;height:108px}.cs-reel .cell canvas{height:64px}
 .cs-hud.touch .tl{left:calc(env(safe-area-inset-left,0px) + 7px);top:calc(env(safe-area-inset-top,0px) + 7px)}
 .cs-hud.touch canvas.radar{width:clamp(72px,22vw,100px);height:clamp(72px,22vw,100px)}
 .cs-hud.touch .bl{bottom:calc(env(safe-area-inset-bottom,0px) + 7px);left:calc(env(safe-area-inset-left,0px) + 8px);transform:none;gap:4px}
 .cs-hud.touch .br{right:calc(env(safe-area-inset-right,0px) + 8px);left:auto;bottom:calc(env(safe-area-inset-bottom,0px) + 7px)}
 .cs-hud.touch .stat{font-size:15px;min-width:0;padding:3px 6px}.cs-hud.touch .ammo{font-size:22px;padding:3px 7px}
 .cs-hud.touch .top{top:calc(env(safe-area-inset-top,0px) + 5px);transform:translateX(-50%) scale(.78)}
}
@media(max-height:520px) and (max-width:900px){
 .cs-hero{padding-top:12px;padding-bottom:12px}
 .cs-hero h1,.cs-hero .title{font-size:clamp(30px,7vh,52px)}
 .cs-modal>.cs-card{max-height:94dvh}
 .cs-hud.touch .tl{top:36px}
}
@media(prefers-reduced-motion:reduce){.cs-menu *,.cs-menu *:before,.cs-menu *:after{animation-duration:.01ms!important;transition-duration:.01ms!important}}

/* Console-browser hardening: keyboard/gamepad focus, TV-distance readability, and no hover-only controls. */
.cs button:focus-visible,.cs a:focus-visible,.cs select:focus-visible,.cs input:focus-visible{outline:3px solid #f2a33a;outline-offset:3px}
@media (min-width:1500px) and (min-height:800px){.cs-menu{font-size:clamp(15px,1vw,20px)}.cs-topnav button{min-height:52px}.cs-btn{min-height:46px}}
@media (hover:none),(pointer:coarse){.cs button,.cs a,.cs select{touch-action:manipulation}.cs button:hover,.cs a:hover{filter:none;transform:none}}
@supports (height:100dvh){.cs-menu{min-height:100dvh}}
@media (max-width:760px){.cs-home{grid-template-columns:minmax(0,1fr);gap:12px}.cs-home .cs-side2{display:none}.cs-hero{min-width:0}.cs-home>*{min-width:0}.cs-page{overflow-x:hidden}}


/* Final phone sizing fix: prevent the launch page from behaving like a full-width desktop modal. */
@media(max-width:600px){
 .cs-page{padding:8px!important;overflow-x:hidden}
 .cs-home{display:flex!important;flex-direction:column!important;align-items:stretch!important;justify-content:flex-start!important;gap:10px!important;min-height:0!important;height:auto!important;max-height:none!important;padding:0!important;overflow:visible!important;background:transparent!important}
 .cs-home>*{width:100%!important;max-width:100%!important;min-width:0!important}
 .cs-hero{padding:14px 12px!important;margin:0!important;border-radius:12px}
 .cs-hero h1,.cs-hero .title{font-size:clamp(30px,9vw,42px)!important;line-height:1!important;margin:4px 0 10px!important}
 .cs-hero p,.cs-hero .sub{font-size:14px!important;line-height:1.4!important;margin:0 0 12px!important}
 .cs-hero .cs-btn,.cs-hero .cs-go{width:100%!important;min-width:0!important;min-height:46px!important;padding:11px 14px!important;font-size:15px!important}
 .cs-home .cs-card,.cs-home .cs-panel2{width:100%!important;max-width:100%!important;margin:0!important}
 .cs-home .cs-h{margin:10px 0 6px!important}
 .cs-home .cs-card{padding:10px!important}
 .cs-home .cs-side2{display:none!important}
}
@media(max-width:380px){
 .cs-top{gap:4px!important;padding:6px 8px!important}
 .cs-logo{font-size:16px!important}
 .cs-chip{font-size:10px!important;padding:4px 6px!important}
 .cs-hero{padding:12px 10px!important}
 .cs-hero h1,.cs-hero .title{font-size:30px!important}
 .cs-home .cs-card{font-size:13px!important}
}
@media(orientation:landscape) and (max-height:500px) and (max-width:900px){
 .cs-home{display:grid!important;grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;align-items:start!important;gap:8px!important}
 .cs-home .cs-hero{padding:8px!important}
 .cs-hero h1,.cs-hero .title{font-size:clamp(24px,5vh,34px)!important}
 .cs-hero p,.cs-hero .sub{font-size:12px!important;margin-bottom:8px!important}
 .cs-hero .cs-btn,.cs-hero .cs-go{min-height:38px!important;padding:7px 10px!important}
}


/* Xbox / TV-browser polish: make the desktop interface legible at couch distance and stop navigation clipping. */
@media (min-width:900px) and (max-width:1500px){
 .cs-topnav{height:56px}
 .cs-brand{padding:0 14px;font-size:21px;letter-spacing:.07em;white-space:nowrap}
 .cs-nav{overflow-x:auto;flex:1 1 auto;min-width:0}
 .cs-nav button{padding:0 10px;font-size:11px;letter-spacing:.09em;gap:6px;white-space:nowrap}
 .cs-nav svg{width:16px;height:16px;flex:none}
 .cs-acct{gap:6px;padding:0 8px;flex:0 0 auto}
 .cs-page{top:56px;padding:14px 16px}
 .cs-home{grid-template-columns:minmax(250px,.88fr) minmax(280px,1.05fr) minmax(210px,.78fr);gap:14px;height:auto;min-height:100%;align-items:start}
 .cs-hero h1{font-size:clamp(36px,3.2vw,48px);margin:14px 0 8px;letter-spacing:.035em}
 .cs-hero .sub{font-size:clamp(15px,1.2vw,18px);line-height:1.45;margin-bottom:18px}
 .cs-go{min-height:52px;padding:14px 20px;font-size:clamp(17px,1.4vw,20px);justify-content:center}
 .cs-panel2 h3{font-size:12px;padding:12px 14px}
 .cs-panel2 .bd{padding:14px}
 .cs-panel2,.cs-card{font-size:14px}
 .cs-page,.cs-home,.cs-home>*{min-width:0}
 .cs-home .cs-panel2,.cs-home .cs-card{max-width:100%}
}
@media (min-width:900px) and (max-width:1120px){
 .cs-brand{padding:0 10px;font-size:18px}
 .cs-nav button{padding:0 7px;font-size:10px;letter-spacing:.04em;gap:4px}
 .cs-acct{gap:4px;padding:0 5px}
 .cs-home{grid-template-columns:minmax(220px,.9fr) minmax(240px,1fr);gap:12px}
}
@media (min-width:1501px){
 .cs-nav button{padding-left:14px;padding-right:14px}
}

/* PC top bar: every tab always fits the window (no sideways scrolling). Tabs share the width and shrink together;
   icons drop first, then labels (each tab keeps its icon and a tooltip), then the account box tightens. */
@media (min-width:761px){
 .cs-topnav{display:flex;align-items:stretch;overflow:hidden}
 .cs-topnav .cs-brand{flex:0 0 auto}
 .cs-topnav .cs-nav{flex:1 1 auto;min-width:0;display:flex;overflow:hidden!important}
 .cs-topnav .cs-nav button{flex:1 1 auto;min-width:0;justify-content:center;padding:0 clamp(3px,.5vw,14px)!important;font-size:clamp(9.5px,.66vw,13px)!important;letter-spacing:clamp(.02em,.06vw,.1em)!important;gap:clamp(3px,.3vw,8px)!important;white-space:nowrap;overflow:hidden}
 .cs-topnav .cs-nav button span{overflow:hidden;text-overflow:ellipsis}
 .cs-topnav .cs-acct{flex:0 0 auto;min-width:0}
}
@media (min-width:761px) and (max-width:2300px){.cs-topnav .cs-nav button svg{display:none}}
@media (min-width:761px) and (max-width:1180px){
 .cs-topnav .cs-nav button svg{display:block;width:17px;height:17px}
 .cs-topnav .cs-nav button span{display:none}
 .cs-topnav #mTop .tl{display:none}
 .cs-topnav .cs-rank{display:none}
}

/* HUD readability: every number sits on a plate dark enough to read over snow, sky or a lit wall (white on 55% black over
   white is about 4.5:1; on the old 35% it was about 2.4:1), with a crisp dark edge on the glyphs for the dark scenes. */
.cs-hud{text-shadow:0 1px 2px #000,0 0 1px #000,0 0 8px rgba(0,0,0,.55)}
.cs-hud .stat,.cs-hud .ammo{background:linear-gradient(90deg,rgba(6,8,11,.66),rgba(6,8,11,.55));border:1px solid rgba(255,255,255,.08)}
.cs-hud .timer,.cs-hud .scoreb{background:rgba(6,8,11,.64)}
.cs-hud .slot{background:rgba(6,8,11,.42);opacity:.72}.cs-hud .slot.on{opacity:1;background:rgba(242,163,58,.42)}
.cs-hud .loc,.cs-hud .money,.cs-hud .buyic{display:table;padding:1px 7px;margin-top:3px;border-radius:3px;background:rgba(6,8,11,.56)}.cs-hud .loc:empty,.cs-hud .money:empty,.cs-hud .buyic:empty{display:none}
.cs-hud .kf{background:rgba(6,8,11,.66)}.cs-hud .chat div{background:rgba(6,8,11,.5)}.cs-hud .hint{background:rgba(6,8,11,.6)}
.cs-hud .team i{box-shadow:0 0 0 1px rgba(0,0,0,.6)}
/* low health: the plate itself turns red and beats (still readable: white on red), as well as the vignette */
.cs-hud .stat.low{color:#fff;background:linear-gradient(90deg,rgba(190,24,16,.78),rgba(150,16,10,.5));animation:csLow 1s ease-in-out infinite}
@keyframes csLow{50%{box-shadow:0 0 0 3px rgba(255,60,40,.55),0 0 22px rgba(255,40,20,.55)}}
/* ammo: orange from a quarter of the magazine, red and beating when it is empty */
.cs-hud .ammo.low{color:#ffb347}.cs-hud .ammo.empty{color:#ff5a4a;animation:csLow 1s ease-in-out infinite}
/* damage direction: up to four arcs round the crosshair, each turning with you so it keeps pointing at the shooter */
.cs-hud .dmgdir{border:0;width:0;height:0;margin:0;opacity:1;transition:none}
.cs-hud .dmgdir i{position:absolute;left:0;top:0;width:max(200px,26vh);height:max(200px,26vh);margin:calc(max(200px,26vh)/-2);border-radius:50%;border-top:max(7px,.8vh) solid rgba(255,52,36,.92);filter:drop-shadow(0 0 6px rgba(255,20,10,.75));opacity:0;will-change:transform,opacity}
/* minimal HUD (Settings > HUD): health, armour, ammo, the crosshair, the score and timer, the kill feed (three rows),
   money only while you can buy, weapon slots only for a moment after a change */
.cs-hud.min .loc,.cs-hud.min .buyic,.cs-hud.min .team{display:none}.cs-hud.min .money:not(.buy){display:none}
.cs-hud.min .slots{opacity:0;transition:opacity .4s}.cs-hud.min .slots.peek{opacity:1;transition:none}
.cs-hud.min .feed .kf:nth-last-child(n+4){display:none}.cs-hud.min canvas.radar{width:clamp(80px,9vw,140px);height:clamp(80px,9vw,140px);opacity:.85}
@media (prefers-reduced-motion:reduce){.cs-hud .stat.low,.cs-hud .ammo.empty{animation:none}}

/* Menu states: every clickable thing answers a press as well as a hover, a new tab fades in (opacity only: a transform
   would carry the fixed GO button on phones with it), tags never go under 11 px at a desk, and Settings has a row of
   section buttons that stays at the top (a long page with a pad was a long walk down to the controller settings). */
.cs-tile:active,.cs-map:active,.cs-case:active,.cs-card.click:active{transform:scale(.985);transition-duration:.05s}
.cs-nav button:active,.cs-tabs button:active,.cs-seg button:active{background:rgba(242,163,58,.2)}
.cs-go:active:not(:disabled){transform:translateY(1px);filter:brightness(.96)}
.cs-tile:focus-visible,.cs-map:focus-visible,.cs-case:focus-visible{border-color:#f2a33a}
.cs-page.cs-in>*{animation:csIn .16s ease-out}@keyframes csIn{from{opacity:0}}
.cs-tag,.cs-tile .st,.cs-tile .eq{font-size:11px}
.cs-jump{position:sticky;top:-1px;z-index:4;display:flex;flex-wrap:wrap;gap:6px;padding:8px 0 12px;margin:-6px 0 4px;background:linear-gradient(180deg,rgba(16,19,23,.98) 75%,rgba(16,19,23,0))}
.cs-jump button{border:1px solid rgba(255,255,255,.12);background:#1b1f25;color:#c8d0da;border-radius:999px;padding:7px 14px;font:700 12px system-ui;letter-spacing:.06em;text-transform:uppercase}
.cs-jump button:hover{border-color:#f2a33a;color:#fff}.cs-jump button:active{background:rgba(242,163,58,.2)}
.cs-page .cs-h{scroll-margin-top:72px}body.kc-tv .cs-jump button{font-size:var(--kc-s);padding:9px 18px}body.kc-tv .cs-page .cs-h{scroll-margin-top:max(90px,10vh)}
@media (prefers-reduced-motion:reduce){.cs-page.cs-in>*{animation:none}}

/* Phones in landscape (touch HUD, screens up to 520 px tall): nothing on top of anything else. Worked out for 844x390,
   932x430 and 667x375 with the notch and home-bar insets (tools/phone/hudlayout.mjs, tests/kysgo/phone.test.mjs): the kill
   feed sat over the ammo, the round banner over the feed, the chat ran under the notch and across the move stick and the
   left fire button, and the plant / defuse bar ran into the use hint. Now the feed starts under the health and ammo row,
   the plant bar sits just under the crosshair (narrower on small phones, clear of the lean buttons), the banner lower but
   still above the crosshair, and the chat beside the radar (the one empty corner), three lines at most.
   The frosted-glass blur behind the plates goes: over a canvas that changes every frame the browser has to blur again
   every frame (GPU time a phone needs for the game; estimated, not measured), and the plates are dark enough without it. */
@media (orientation:landscape) and (max-height:520px){
 .cs-hud.touch .feed{top:74px}
 .cs-hud.touch .center{top:38%}.cs-hud.touch .prog{top:54%;width:min(260px,36vw)}
 .cs-hud.touch .chat{left:calc(env(safe-area-inset-left,0px) + 116px);top:74px;bottom:auto;width:min(22vw,240px);font-size:11px}.cs-hud.touch .chat div:nth-last-child(n+4){display:none}
}
.cs-hud.touch .stat,.cs-hud.touch .ammo,.cs-hud.touch .timer,.cs-hud.touch .scoreb,.cs-hud.touch .hint,.cs-hud.touch .spec,.cs-hud.touch .kf{backdrop-filter:none;-webkit-backdrop-filter:none}
.cs-hud.touch .kf,.cs-hud.touch .spec{background:rgba(6,8,11,.72)}

/* phones (a finger, a notch): every target at least 44 px tall (tools/phone/menucheck.mjs found 10-11 under it at 844x390 and 390x844),
   nothing under the notch in landscape or under the status bar in portrait (a Home Screen app draws beneath it) */
@media (pointer:coarse){.cs-menu .cs-btn,.cs-modal .cs-btn,.cs-panel .cs-btn,.cs-jump button,.cs-seg button,.cs-card select{min-height:44px}.cs-ibtn{min-width:44px;min-height:44px}.cs-acct #mTop{min-height:44px;display:inline-flex;align-items:center}}
@media (pointer:coarse) and (orientation:landscape) and (max-height:500px){.cs-topnav{height:46px;padding-left:env(safe-area-inset-left,0px);padding-right:env(safe-area-inset-right,0px)}
  .cs-page{top:46px;padding-left:calc(12px + env(safe-area-inset-left,0px));padding-right:calc(12px + env(safe-area-inset-right,0px));}.cs-hero .cs-btn,.cs-hero .cs-go{min-height:44px!important}.cs-menu .cs-nav button span{font-size:10.5px}}
@media (pointer:coarse) and (orientation:landscape) and (max-width:700px){.cs-acct #mTop{font-size:11px}}
@media (pointer:coarse) and (orientation:portrait){.cs-topnav{padding-top:env(safe-area-inset-top,0px);height:calc(54px + env(safe-area-inset-top,0px))}.cs-page{top:calc(54px + env(safe-area-inset-top,0px))}.cs-menu .cs-nav button,.cs-menu .cs-nav button span{font-size:10.5px}.cs-acct #mTop{font-size:11px}}
`;
export function injectCss() { if (document.getElementById('cs-css')) return; const s = document.createElement('style'); s.id = 'cs-css'; s.textContent = CSS + MENU_CSS; document.head.appendChild(s); }

// ---- item pictures: the finish painted inside the weapon's silhouette ----
const SIL = {  // rough side-on outlines per category, in a 100x40 box
  pistol: [[20, 12], [78, 12], [80, 20], [48, 20], [46, 34], [34, 34], [36, 20], [20, 20]],
  smg: [[8, 14], [80, 12], [92, 16], [80, 20], [56, 20], [54, 36], [46, 36], [46, 22], [30, 22], [26, 30], [8, 24]],
  rifle: [[2, 14], [36, 12], [92, 12], [98, 15], [70, 18], [60, 18], [58, 34], [50, 34], [50, 20], [40, 20], [34, 30], [24, 30], [26, 20], [2, 22]],
  sniper: [[2, 16], [30, 14], [36, 8], [62, 8], [64, 14], [98, 14], [98, 17], [56, 19], [52, 32], [44, 32], [44, 20], [30, 22], [2, 26]],
  heavy: [[2, 14], [30, 12], [96, 12], [96, 18], [60, 18], [56, 30], [46, 30], [46, 20], [30, 22], [2, 26]],
  knife: [[6, 22], [40, 18], [92, 16], [70, 26], [40, 26], [36, 30], [6, 30]],
};
// white weapon silhouettes for the kill feed and weapon slots (like the classic HUD icons)
const iconCache = new Map();
export function weaponIcon(wid) {
  if (iconCache.has(wid)) return iconCache.get(wid);
  const w = W_BY_ID[wid], c = document.createElement('canvas'); c.width = 96; c.height = 36; const g = c.getContext('2d');
  g.fillStyle = '#fff';
  if (G_BY_ID[wid]) { g.beginPath(); g.ellipse(48, 21, 9, 12, 0, 0, 7); g.fill(); g.fillRect(45, 4, 6, 6); }
  else if (wid === 'c4') { g.fillRect(28, 10, 40, 18); }
  else if (wid === 'bomb') { g.beginPath(); g.arc(48, 20, 13, 0, 7); g.fill(); }
  else {
    const sil = !w || w.cat === 'knife' ? SIL.knife : SIL[w.cat === 'smg' ? 'smg' : w.cat === 'sniper' ? 'sniper' : w.cat === 'heavy' ? 'heavy' : w.cat === 'rifle' ? 'rifle' : 'pistol'];
    const sc = w && w.cat === 'pistol' ? 0.62 : 1, ox = (96 - 96 * sc) / 2;
    g.beginPath(); sil.forEach(([x, y], k) => (k ? g.lineTo : g.moveTo).call(g, ox + x / 100 * 96 * sc, 2 + y / 40 * 32 * sc + (1 - sc) * 14)); g.closePath(); g.fill();
  }
  const url = c.toDataURL(); iconCache.set(wid, url); return url;
}
export function drawItem(canvas, item) {
  const info = itemInfo(item); const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
  g.clearRect(0, 0, W, H);
  if (!info) return canvas;
  if (info.kind === 'sticker') {   // the design, on a dark card; Holo gets a rainbow sheen
    g.fillStyle = '#1c2533'; g.fillRect(0, 0, W, H); const sz = Math.min(W, H) * 0.9; g.drawImage(sprayCanvas(info.weapon), (W - sz) / 2, (H - sz) / 2, sz, sz);
    if (info.holo) { const gr = g.createLinearGradient(0, 0, W, H); ['#ff4a4a', '#ffd23a', '#4aff8a', '#4ab0ff', '#d24aff'].forEach((c, i) => gr.addColorStop(i / 4, c)); g.globalCompositeOperation = 'overlay'; g.globalAlpha = 0.55; g.fillStyle = gr; g.fillRect(0, 0, W, H); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
    return canvas;
  }
  if (info.kind === 'emote') {
    const e = EMOTE_BY_ID[info.weapon] || {}, cx = W / 2, s = H / 100;
    g.fillStyle = '#1c2533'; g.fillRect(0, 0, W, H); g.strokeStyle = '#f2a33a'; g.lineWidth = 5 * s; g.lineCap = 'round';
    const arms = { wave: [[-20, -10], [22, -38]], dance: [[-24, -30], [24, 6]], dab: [[-26, -20], [18, -20]], tpose: [[-34, 0], [34, 0]], floss: [[-26, 14], [-6, 14]], chicken: [[-14, -6], [14, -6]],
      fart: [[-18, 14], [18, 14]], worm: [[-30, 10], [30, 10]], salute: [[-16, 16], [8, -26]], flex: [[-22, -24], [22, -24]], cry: [[-8, -30], [8, -30]], twerk: [[-20, 18], [20, 18]] }[e.anim] || [[-18, 14], [18, 14]];
    g.beginPath(); g.arc(cx, 22 * s, 9 * s, 0, 7); g.stroke();
    g.beginPath(); g.moveTo(cx, 31 * s); g.lineTo(cx, 62 * s); g.moveTo(cx, 62 * s); g.lineTo(cx - 14 * s, 92 * s); g.moveTo(cx, 62 * s); g.lineTo(cx + 14 * s, 92 * s);
    for (const [ax, ay] of arms) { g.moveTo(cx, 40 * s); g.lineTo(cx + ax * s, 40 * s + ay * s); } g.stroke();
    if (e.anim === 'fart') { g.fillStyle = '#9ac84a99'; g.beginPath(); g.arc(cx + 22 * s, 70 * s, 12 * s, 0, 7); g.fill(); }
    return canvas;
  }
  if (info.kind === 'agent') {
    const a = AGENT_BY_ID[info.weapon], L = a.look, cx = W / 2, s = H / 100;
    g.fillStyle = L.legs; g.fillRect(cx - 14 * s, 58 * s, 11 * s, 36 * s); g.fillRect(cx + 3 * s, 58 * s, 11 * s, 36 * s);
    g.fillStyle = L.body; g.fillRect(cx - 20 * s, 26 * s, 40 * s, 36 * s); g.fillRect(cx - 30 * s, 28 * s, 9 * s, 28 * s); g.fillRect(cx + 21 * s, 28 * s, 9 * s, 28 * s);
    if (L.speedo) { g.fillStyle = L.speedo; g.fillRect(cx - 20 * s, 54 * s, 40 * s, 9 * s); }
    g.fillStyle = L.head; g.fillRect(cx - 12 * s, 4 * s, 24 * s, 22 * s);
    g.fillStyle = L.hatColor || '#333'; if (L.hat && L.hat !== 'none') g.fillRect(cx - 13 * s, 2 * s, 26 * s, 7 * s);
    return canvas;
  }
  const w = W_BY_ID[info.weapon];
  const sil = info.kind === 'knife' ? SIL.knife : SIL[w ? (w.cat === 'smg' ? 'smg' : w.cat === 'sniper' ? 'sniper' : w.cat === 'heavy' ? 'heavy' : w.cat === 'rifle' ? 'rifle' : 'pistol') : 'rifle'];
  const pat = document.createElement('canvas'); pat.width = 128; pat.height = 48; paintSkin(pat, info.paint, item.seed, item.float);
  g.save(); g.beginPath(); sil.forEach(([x, y], k) => (k ? g.lineTo : g.moveTo).call(g, x / 100 * W, y / 40 * H)); g.closePath();
  g.fillStyle = '#222'; g.fill(); g.clip(); g.drawImage(pat, 0, 0, W, H); g.restore();
  g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 1.5; g.beginPath(); sil.forEach(([x, y], k) => (k ? g.lineTo : g.moveTo).call(g, x / 100 * W, y / 40 * H)); g.closePath(); g.stroke();
  return canvas;
}
// today's prize pool: size, the stat it ranks by, time left, the top five and your standing; yesterday's payout
// copy text without the clipboard API (the kit's rules keep games away from device APIs): a selected text box + copy
function copyText(t) { const a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(a); a.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; } a.remove(); return ok; }
const POOL_STAT = { kills: 'kills', mvps: 'MVPs', wins: 'wins' };
function poolCard(p) {
  if (!p) return '';
  const left = Math.max(0, new Date(p.ends) - Date.now()), h = Math.floor(left / 3.6e6), mn = Math.floor(left / 6e4) % 60, st = POOL_STAT[p.category] || p.category;
  const last = p.last && p.last.results ? p.last : null;
  return `<div class="cs-card" style="border:1px solid #f2a33a55;background:linear-gradient(135deg,#2a2112,#161a20)"><div class="cs-row"><b style="font-size:18px">🏆 Daily prize pool: 🪙 ${(+p.coins).toLocaleString()}</b><span style="flex:1"></span><span class="cs-chip">pays out at 11pm New York · ${h}h ${mn}m left</span></div>
    <div class="cs-mut cs-small" style="margin:6px 0">Today ranks by <b style="color:#fff">most ${esc(st)}</b> (kills → MVPs → wins, rotating daily). 1st 50% · 2nd 25% · 3rd 15% · everyone else who played shares 10%. Case spins and House purchases fill it.</div>
    <div class="cs-row" style="flex-wrap:wrap;gap:14px">${(p.top || []).map((t, k) => `<span>${['🥇', '🥈', '🥉', '4.', '5.'][k]} <b>${esc(t.name)}</b> <span class="cs-mut">${t.stat} ${esc(st)}</span></span>`).join('') || '<span class="cs-mut">Nobody has played yet today: be first.</span>'}</div>
    ${p.me ? `<div class="cs-small" style="margin-top:6px">You: <b>#${p.me.rank}</b> with ${p.me.stat} ${esc(st)} over ${p.me.matches} match${p.me.matches === 1 ? '' : 'es'}</div>` : '<div class="cs-small cs-mut" style="margin-top:6px">Play a match today to get a share.</div>'}
    ${last ? `<div class="cs-small cs-mut" style="margin-top:6px">Last payout (${esc(POOL_STAT[last.category] || last.category)}): 🪙 ${(+last.coins).toLocaleString()}${last.mine > 0 ? ` · <b style="color:#7ed957">you won 🪙 ${(+last.mine).toLocaleString()}</b>` : ''}${last.results[0] ? ` · winner ${esc(last.results[0].name)}` : ''}</div>` : ''}</div>`;
}
const itemCard = (item, extra = '', eqTag = '') => {
  const info = itemInfo(item); if (!info) return '';
  return `<div class="cs-tile${info.tier === 6 ? ' mythic' : ''}" data-uid="${esc(item.uid)}" style="--rc:${info.rarity.color}"><div class="img"><canvas width="320" height="160" data-draw="${esc(item.uid)}"></canvas></div>
    ${item.st ? '<span class="st">TALLY</span>' : ''}${eqTag ? `<span class="eq">${esc(eqTag)}</span>` : item.listed ? '<span class="eq" style="color:#7ed957">LISTED</span>' : ''}
    <div class="tx"><div class="w">${esc(info.wpn)}${info.wear ? ' · ' + esc(info.wear.key) : ''}${gradeBadge(item)}</div><div class="n">${esc(info.finish)}</div>${extra ? `<div class="pr">${extra}</div>` : ''}</div><div class="rb"></div></div>`;
};
// draw every item picture in a container: the 3D render when available, the flat drawing meanwhile / otherwise
function paintAll(root, items) {
  root.querySelectorAll('canvas[data-draw]').forEach((c) => {
    const it = items.find((x) => x.uid === c.dataset.draw); if (!it) return;
    const ok = thumb(it, (url) => { const im = new Image(); im.onload = () => { const g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height); const k = Math.min(c.width / im.width, c.height / im.height); g.drawImage(im, (c.width - im.width * k) / 2, (c.height - im.height * k) / 2, im.width * k, im.height * k); }; im.src = url; });
    if (!ok) drawItem(c, it);
  });
}
const ICON = {  // nav icons (simple inline SVG paths)
  story: 'M3 5c3-1 6-1 8 1v14c-2-2-5-2-8-1zM21 5c-3-1-6-1-8 1v14c2-2 5-2 8-1z',
  community: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM2 12h20M12 2c3.5 3 3.5 17 0 20M12 2c-3.5 3-3.5 17 0 20',
  guns: 'M11 2h2v4h-2zM11 18h2v4h-2zM2 11h4v2H2zM18 11h4v2h-4zM12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm0 2a3 3 0 1 1 0 6 3 3 0 0 1 0-6z',
  home: 'M12 3l9 8h-3v9h-5v-6h-2v6H6v-9H3z', play: 'M7 4l13 8-13 8z', pass: 'M5 3h14v18l-7-4-7 4z', inv: 'M4 7h16v13H4zM8 7V4h8v3', crates: 'M3 8l9-5 9 5v8l-9 5-9-5zM12 13v8M3 8l9 5 9-5',
  market: 'M4 9l2-5h12l2 5zM5 9h14v11H5zM9 14h6', quests: 'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z', friends: 'M8 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM1 21c0-4 3-7 7-7s7 3 7 7zM17 11a3 3 0 1 0 0-6M16 14c4 0 7 3 7 7h-6', admin: 'M12 2l9 4v6c0 5-4 9-9 10-5-1-9-5-9-10V6z', profile: 'M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM3 22c1-5 5-8 9-8s8 3 9 8z', settings: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM10 2h4l1 3 3 1 3-1 2 3-2 3 1 2-1 2 2 3-2 3-3-1-3 1-1 3h-4l-1-3-3-1-3 1-2-3 2-3-1-2 1-2-2-3 2-3 3 1 3-1z',
};
const svg = (k) => `<svg viewBox="0 0 24 24"><path d="${ICON[k] || ICON.home}"/></svg>`;
// sniper scope reticles (drawn over the scope view) and the aim-down-sights optics' reticles
const RS = (inner) => `<svg viewBox="-100 -100 200 200" style="position:absolute;left:50%;top:50%;width:68vh;height:68vh;transform:translate(-50%,-50%)">${inner}</svg>`;
const RETICLES = {
  duplex: RS('<path d="M-100 0H-22M22 0H100M0 -100V-22M0 22V100" stroke="#000" stroke-width="3"/><path d="M-22 0H22M0 -22V22" stroke="#000" stroke-width="0.8"/>'),
  mildot: RS('<path d="M-100 0H100M0 -100V100" stroke="#000" stroke-width="0.8"/>' + [-60, -45, -30, -15, 15, 30, 45, 60].map((k) => `<circle cx="${k}" cy="0" r="1.8"/><circle cx="0" cy="${k}" r="1.8"/>`).join('')),
  dotret: RS('<path d="M-100 0H-30M30 0H100M0 -100V-30M0 30V100" stroke="#000" stroke-width="2"/><circle r="2.4" fill="#ff2a2a"/>'),
  circle: RS('<circle r="22" fill="none" stroke="#000" stroke-width="1.2"/><path d="M-100 0H-22M22 0H100M0 -100V-22M0 22V100" stroke="#000" stroke-width="1"/><circle r="1" />'),
  chevret: RS('<path d="M-9 9L0 0L9 9" fill="none" stroke="#ff3a2a" stroke-width="1.6"/><path d="M0 14V100M-100 0H-40M40 0H100" stroke="#000" stroke-width="1.2"/>'),
  hotdog: RS('<ellipse rx="16" ry="5" fill="#d8a050"/><ellipse rx="18" ry="3" fill="#b8402a"/><path d="M-14 -1Q-10 -4 -6 -1T2 -1T10 -1" stroke="#f2d33c" fill="none" stroke-width="1.2"/><path d="M-100 0H-24M24 0H100M0 -100V-12M0 12V100" stroke="#000" stroke-width="1"/>'),
};
const ADS_RET = {
  reddot: '<div class="dot"></div>',
  holo: '<svg viewBox="-20 -20 40 40" class="holo"><circle r="13" fill="none" stroke="#ff3030" stroke-width="1.3"/><circle r="1.6" fill="#ff3030"/><path d="M0 -13V-9M0 13V9M-13 0H-9M13 0H9" stroke="#ff3030" stroke-width="1.3"/></svg>',
  acog: '<svg viewBox="-20 -20 40 40" class="chev"><path d="M-3.5 3L0 -0.5L3.5 3" fill="none" stroke="#ff3a2a" stroke-width="1"/><path d="M0 3.5V14M-12 0H-6M6 0H12" stroke="#111" stroke-width="0.6"/></svg>',
};
// a case drawn from its pull set's colours (a box with a stripe and the case's name)
function drawCase(c, crate) {
  const g = c.getContext('2d'), W = c.width, H = c.height, cols = [...new Set(crate.items.filter((i) => i.paint).map((i) => i.paint.c[0]))].slice(0, 3);
  const a = cols[0] || '#5a6a7a', b = cols[1] || '#2a3038';
  g.clearRect(0, 0, W, H);
  const x = W * 0.16, y = H * 0.18, w = W * 0.68, h = H * 0.66;
  g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(W / 2, y + h + 6, w * 0.48, 7, 0, 0, 7); g.fill();
  const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, a); gr.addColorStop(1, b); g.fillStyle = gr; g.fillRect(x, y, w, h);
  g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x, y, w, 4); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x, y + h * 0.42, w, h * 0.16);
  g.fillStyle = cols[2] || '#f2a33a'; g.fillRect(x + w * 0.42, y + h * 0.36, w * 0.16, h * 0.28);
  g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 2; g.strokeRect(x, y, w, h);
  // then the real one: a 3D hard case in the studio (drawn once per case, cached)
  setTimeout(() => { let url = null; try { url = caseShot(crate); } catch (e) { url = null; } if (!url || !c.isConnected) return;
    const im = new Image(); im.onload = () => { g.clearRect(0, 0, W, H); const s = Math.min(W / im.width, H / im.height) * 1.15, iw = im.width * s, ih = im.height * s; g.drawImage(im, (W - iw) / 2, (H - ih) / 2, iw, ih); }; im.src = url; }, 40);
}

// ======================================================================================================================
// main menu
// ======================================================================================================================
export class Menu {
  constructor(cfg, profile, h) { this.cfg = cfg; this.P = profile; this.h = h; this.tab = 'home'; this.sel = { mode: '5v5', map: 'dust', bot: (() => { try { return matchMedia('(pointer: coarse)').matches ? 'easy' : 'normal'; } catch (e) { return 'normal'; } })(), host: 'bots' }; this.lobbies = []; }   // phones start on Easy bots
  show() {
    injectCss();
    this.root = document.createElement('div'); this.root.className = 'cs cs-menu';
    const title = esc(this.cfg.title || 'KYS:GO').replace(/[:-]/, (m) => `<i>${m}</i>`);
    this.root.innerHTML = `<canvas class="cs-stage"></canvas><div class="cs-vig"></div>
      <div class="cs-topnav"><div class="cs-brand">${title}</div><nav class="cs-nav">${(this.h.back ? [['inv', 'Inventory'], ['guns', 'Gunsmith'], ['settings', 'Settings']] : [['home', 'Home'], ['play', 'Play'], ['story', 'Story'], ['inv', 'Items'], ['guns', 'Guns'], ['crates', 'Cases'], ['pass', 'Pass'], ['market', 'Market'], ['friends', 'Friends'], ['community', 'Social'], ['quests', 'Quests'], ['profile', 'Profile'], ['settings', 'Settings'], ...(this.P.admin ? [['admin', 'Admin']] : [])])
        .map(([k, n]) => `<button data-tab="${k}" title="${n}">${svg(k)}<span>${n}</span></button>`).join('')}</nav>
        <div class="cs-acct"><button class="cs-coinbox" id="mTop" style="cursor:pointer;color:#7ed957">＋<span class="tl"> TOP UP</span></button><span class="cs-coinbox" id="mCoins"></span><div class="cs-rank"><b id="mLvlN">1</b><div><div style="font:700 11px system-ui;color:#c8d0da" id="mName"></div><div class="xp"><i id="mXp"></i></div></div></div>
        ${this.h.back ? '<button class="cs-btn" id="mBack" style="margin-right:8px">◀ BACK TO PARTY</button>' : ''}<button class="cs-ibtn" id="mFull" title="Fullscreen (also makes Ctrl-crouch safe)">⛶</button></div></div>
      <div class="cs-page" id="mBody"></div>`;
    document.body.appendChild(this.root);
    this.root.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { this.tab = b.dataset.tab; this.h.sound('tick'); this.render(); }));
    this.off = this.P.on(() => this.top());
    $('#mFull', this.root).onclick = () => { const d = document.documentElement; if (document.fullscreenElement) document.exitFullscreen(); else if (d.requestFullscreen) d.requestFullscreen().then(() => navigator.keyboard && navigator.keyboard.lock && navigator.keyboard.lock().catch(() => {})).catch(() => {}); };
    this.adminShown = this.P.admin;
    this.stage = stage($('.cs-stage', this.root), this.stageLook());
    $('#mTop', this.root).onclick = () => this.topUp();
    if (this.h.back) $('#mBack', this.root).onclick = () => this.h.back();   // opened from a story party: loadouts only, then back
    this.render();
    this.P.daily().then((n) => n && this.h.toast(`Login streak day ${this.P.d.streak || 1}: +${n} coins`));
  }
  // top-up (shared SDK): Cash App in person, or SOL to STUMF with the account's deposit code (credited automatically)
  topUp() { sdkTopUp(this.cfg, { who: this.P.tag ? `${this.P.d.name || 'Player'}#${this.P.tag}` : this.P.d.name, code: this.P.signedIn ? this.P.dep : null, game: 'kysgo', coins: 'coins' }); }
  stageLook() {  // the equipped T agent (else the default) holding the equipped AK skin's gun
    const lo = this.P.loadoutFor('T'), a = AGENT_BY_ID[lo.agent] || AGENT_BY_ID.a_t_default;
    return { look: a.look, team: a.team === 'any' ? 'T' : a.team, wid: 'ak47' };
  }
  hide() { if (this.stage) this.stage.stop(); this.stage = null; if (this.root) this.root.remove(); this.root = null; if (this.off) this.off(); if (this.lb) { this.lb.close(); this.lb = null; } }
  top() {
    if (!this.root) return;
    const P = this.P, lv = P.level, need = lv ** 2 * 100, prev = (lv - 1) ** 2 * 100;
    $('#mLvlN', this.root).textContent = lv; $('#mXp', this.root).style.width = Math.round((P.d.xp - prev) / (need - prev) * 100) + '%';
    $('#mName', this.root).textContent = (P.d.name || 'Player') + (P.tag ? '#' + P.tag : '') + (P.signedIn ? (P.online ? ' ☁' : ' (offline)') : '');
    $('#mCoins', this.root).textContent = `🪙 ${P.d.coins.toLocaleString()}`;
    if (P.betaNew) { P.betaNew = false; this.h.toast('🧪 Beta Tester costume added to your inventory. Thanks for testing early!'); }
  }
  render() {
    if (!this.root) return;
    this.top();
    this.root.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === this.tab));
    const B = $('#mBody', this.root);
    B.classList.toggle('solid', this.tab !== 'home');
    if (this.P.admin !== this.adminShown) { this.adminShown = this.P.admin; this.hide(); this.show(); return; }
    if (this.tab !== 'play' && this.tab !== 'home' && this.lb) { this.lb.close(); this.lb = null; }
    this['tab_' + this.tab](B);
    if (this.shownTab !== this.tab) { this.shownTab = this.tab; B.classList.remove('cs-in'); void B.offsetWidth; B.classList.add('cs-in'); B.scrollTop = 0; }   // a new tab fades in from its top; a re-render of the same tab stays put
  }
  // ---- HOME: the stage, a big GO, and the side panels ----
  // Download: install the game as an app on whatever this is. Android / PC (Chrome, Edge): one tap installs it (its own
  // icon, full screen, no browser bars); iPhone / iPad: Safari's Add to Home Screen; an Android APK when one is published
  downloadPanel() {
    const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), android = /Android/.test(ua);
    if (ios && window.__kysgoShell) { window.__kysgoShell.installScreen(); return; }   // iPhone / iPad: the app shell's own screen (steps with icons, and the save code for moving to the app)
    const ip = window.__installPrompt, ov = document.createElement('div'); ov.className = 'cs'; ov.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(460px,92vw);max-height:90vh;overflow:auto;z-index:500;background:#15191f;border:1px solid #2a313b;border-radius:10px;padding:18px 20px;color:#e8ecf0;box-shadow:0 20px 60px rgba(0,0,0,.6);font-family:inherit';
    const step = (n, t) => `<div style="display:flex;gap:6px;align-items:flex-start;margin:7px 0"><b style="color:#ff9a3a;flex:0 0 22px">${n}.</b><span style="flex:1;min-width:0">${t}</span></div>`;
    ov.innerHTML = `<b style="font-size:20px">⬇ Get KYS:GO</b>
      ${ios ? `<div class="cs-small cs-mut" style="margin:6px 0 10px">On iPhone / iPad it installs from Safari as a full-screen app (Apple doesn't allow game downloads outside the App Store):</div>
        ${step(1, 'Open this page in <b>Safari</b>.')}${step(2, 'Tap <b>Share</b> (the square with the arrow).')}${step(3, 'Tap <b>Add to Home Screen</b>, then <b>Add</b>.')}${step(4, 'Open KYS:GO from the new icon: it runs full screen, turn the phone sideways.')}`
      : `<div class="cs-small cs-mut" style="margin:6px 0 10px">${android ? 'Installs as an app on your phone: its own icon, full screen, landscape.' : 'Installs as a desktop app: its own window and icon, no browser bars.'}</div>
        ${ip ? '<button class="cs-go" id="dlGo" style="width:100%">Install KYS:GO</button>' : android ? step(1, 'Open this page in <b>Chrome</b>.') + step(2, 'Tap <b>⋮</b> (top right) → <b>Install app</b> (or <b>Add to Home screen</b>).') + step(3, 'Open KYS:GO from the new icon.') : step(1, 'Open this page in <b>Chrome</b> or <b>Edge</b>.') + step(2, 'Click the <b>install icon</b> at the right of the address bar (or menu → <b>Install KYS:GO</b>).') + step(3, 'Launch it from your desktop / Start menu.')}
        ${android ? '<div id="dlApk" class="cs-small cs-mut" style="margin-top:10px"></div>' : ''}`}
      <div style="margin-top:14px;text-align:right"><button class="cs-btn alt" id="dlX">Close</button></div>`;
    document.body.appendChild(ov);
    ov.querySelector('#dlX').onclick = () => ov.remove();
    const go = ov.querySelector('#dlGo'); if (go) go.onclick = async () => { try { ip.prompt(); const r = await ip.userChoice; if (r && r.outcome === 'accepted') { window.__installPrompt = null; ov.remove(); } } catch (e) { /* already used */ } };
    const apk = ov.querySelector('#dlApk');
    if (apk) fetch('kysgo.apk', { method: 'HEAD' }).then((r) => { if (r.ok) apk.innerHTML = 'Prefer an APK file? <a href="kysgo.apk" download style="color:var(--o)">Download kysgo.apk</a> (allow installs from your browser when Android asks).'; }).catch(() => {});
  }
  tab_home(B) {
    const P = this.P; P.ensureQuests();
    const q = P.d.quests.filter((x) => !x.weekly), featured = CRATES[(Math.floor(Date.now() / 86400000)) % (CRATES.length - 1)];
    const passReady = (Array.from({ length: P.level }, (_, i) => i + 1)).filter((t) => t <= 50 && !(P.d.pass || []).includes(t)).length;
    B.innerHTML = `<div class="cs-home"><div class="cs-hero"><h1>${esc(this.cfg.title || 'KYS:GO').replace(/[:-]/, (m) => `<i>${m}</i>`)}</h1><div class="sub">${esc(this.cfg.tagline || '')}</div>
        <button class="cs-go" id="hGo">▶ PLAY</button>
        ${matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches ? '' : '<div><button class="cs-btn alt" id="hDl" style="margin-top:12px">⬇ Download</button></div>'}
        ${P.cloud && !P.signedIn ? '<div class="cs-signup"><b>Make a free account</b><div class="cs-small cs-mut" style="margin:4px 0 10px">Keep your skins and coins on every device, add friends, trade. Takes 20 seconds.</div><button class="cs-btn" id="hAcct" style="width:100%">Create account / Sign in</button></div>' : ''}
        <div class="cs-panel2" style="margin-top:26px;max-width:380px"><h3>Quick match</h3><div class="bd"><div class="cs-small cs-mut" id="hSel"></div></div></div></div><div></div>
      <div class="cs-side2"><div id="hPool"></div><div class="cs-panel2"><h3>Featured case</h3><div class="bd" style="text-align:center;cursor:pointer" id="hCase"><canvas width="240" height="120" style="width:100%"></canvas><b>${esc(featured.name)}</b><div class="cs-small cs-mut">${esc(featured.desc)}</div></div></div>
        <div class="cs-panel2"><h3>Daily quests</h3><div class="bd">${q.map((x) => `<div style="margin-bottom:9px"><div class="cs-row cs-small"><span>${esc(x.text)}</span><span style="flex:1"></span><span class="cs-coin">${x.claimed ? '✓' : '🪙 ' + x.coins}</span></div><div class="cs-bar" style="height:4px;margin-top:4px"><i style="width:${Math.round(x.prog / x.goal * 100)}%"></i></div></div>`).join('')}</div></div>
        <div class="cs-panel2"><h3>Free battle pass</h3><div class="bd cs-small">Level ${P.level} · ${passReady ? `<b style="color:#f2a33a">${passReady} reward${passReady > 1 ? 's' : ''} to claim</b>` : 'keep playing for the next reward'}</div></div></div></div>`;
    $('#hSel', B).textContent = `${MODES[this.sel.mode].name} · ${MAPS[this.sel.map].name} · bots ${BOT_LEVELS[this.sel.bot].name}`;
    P.poolStatus().then((p) => { const el = $('#hPool', B); if (el && p) el.innerHTML = poolCard(p); }).catch(() => {});
    $('#hGo', B).onclick = () => { this.tab = 'play'; this.render(); };
    const dl = $('#hDl', B); if (dl) dl.onclick = () => this.downloadPanel();
    const ha = $('#hAcct', B); if (ha) ha.onclick = () => { this.tab = 'profile'; this.render(); setTimeout(() => { const e = $('#aE', this.root); if (e) e.focus(); }, 50); };
    drawCase($('#hCase canvas', B), featured); $('#hCase', B).onclick = () => this.contents(featured.id);
  }
  // ---- PLAY: mode tabs, map tiles, bots, then GO ----
  tab_play(B) {
    const s = this.sel;
    const fits = (m) => !m.story && (m.modes || []).includes(s.mode);
    if (!MAPS[s.map] || !fits(MAPS[s.map])) { const f = Object.values(MAPS).find(fits); if (f) s.map = f.id; }
    B.innerHTML = `<div class="cs-tabs">${Object.entries(MODES).filter(([, m]) => !m.hidden).map(([k, m]) => `<button data-mode="${k}" class="${s.mode === k ? 'on' : ''}">${esc(m.name)}</button>`).join('')}</div>
      <div class="cs-small cs-mut" style="margin:-6px 0 14px">${MODES[s.mode].about ? esc(MODES[s.mode].about) + (MODES[s.mode].kind === 'kz' ? '' : ' · bots fill empty slots') : `${MODES[s.mode].bomb ? 'Bomb defusal' : 'Combat only: no kill when time runs out = draw'} · first to ${MODES[s.mode].winTo} · bots fill empty slots`}</div>
      <div class="cs-maps">${Object.values(MAPS).filter(fits).map((m) => `<div class="cs-map ${s.map === m.id ? 'on' : ''}" data-map="${m.id}"><canvas width="440" height="260" data-mapprev="${m.id}"></canvas><span class="ck"></span><div class="nm">${esc(m.name)}<small>parody of ${esc(m.parody)}</small></div></div>`).join('')}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="cs-btn alt" id="pEdit">🛠 Map editor</button><button class="cs-btn alt" id="pComm">🌍 Community maps</button>${MAPS[s.map] && MAPS[s.map].custom ? '<button class="cs-btn alt" id="pEditThis">✏️ Edit this map</button>' : ''}</div>
      <div class="cs-cols" style="display:grid;grid-template-columns:1fr 340px;gap:22px;margin-top:20px">
        <div><div class="cs-sec">Lobby</div><div class="cs-seg">${[['bots', 'Offline with bots'], ['pub', 'Host public'], ['priv', 'Host private'], ['ranked', '🏆 Ranked']].map(([k, n]) => `<button data-host="${k}" class="${s.host === k ? 'on' : ''}">${n}</button>`).join('')}</div>
          <div class="cs-sec">Weather</div><div class="cs-seg">${Object.entries(WEATHER).map(([k, w]) => `<button data-wx="${k}" class="${(s.weather || 'day') === k ? 'on' : ''}">${esc(w.name)}</button>`).join('')}</div>
          <div class="cs-sec">Bot difficulty</div><div class="cs-seg">${Object.entries(BOT_LEVELS).filter(([k, b]) => !b.hidden && (s.host !== 'ranked' || RANKED_BOTS.includes(k))).map(([k, b]) => `<button data-bot="${k}" class="${s.bot === k ? 'on' : ''}">${b.name}</button>`).join('')}</div>
          ${s.host === 'ranked' ? (() => { const rk = this.P.d.rank || { rr: 0, n: 0, w: 0 }, R = RANKS[rankOf(rk.rr)], nx = RANKS[rankOf(rk.rr) + 1];
            return `<div class="cs-panel2" style="margin-top:10px"><h3>Your rank</h3><div class="bd"><b style="color:${R.c};font-size:18px">${rk.n < PLACEMENTS ? 'Unranked' : esc(R.name)}</b>
              <div class="cs-small cs-mut">${rk.n < PLACEMENTS ? `Placement matches: ${rk.n}/${PLACEMENTS} (double rating swings)` : `${rk.rr} RR${nx ? ` · ${nx.rr - rk.rr} to ${esc(nx.name)}` : ' · top rank'}`} · ${rk.w} wins</div>
              <div class="cs-small cs-mut" style="margin-top:6px">Ranked rules: bots only on Normal or Hard, and one team must be all real players before it starts. Wins vs bot opponents count half. First time you reach a rank: 300 coins × its tier.${this.P.cloud && !this.P.signedIn ? ' <b>Sign in to save your rank.</b>' : ''}</div></div></div>`; })() : ''}
          <div style="margin-top:22px;display:flex;gap:10px;flex-wrap:wrap"><button class="cs-go" id="pGo">GO</button><button class="cs-btn" id="pQuick" title="Joins the open ranked lobby closest to your rating in your region, or hosts one">🏆 Find ranked match</button></div>
          <div class="cs-small cs-mut" style="margin-top:8px">Voice chat: hold <b>V</b> to talk to your team.</div></div>
        <div><div class="cs-panel2"><h3>Join a friend</h3><div class="bd"><div class="cs-row"><input id="pCode" maxlength="5" placeholder="INVITE CODE" style="flex:1;text-transform:uppercase"><button class="cs-btn" id="pJoin">Join</button></div></div></div>
          <div class="cs-panel2"><h3>Open lobbies</h3><div class="bd" id="pList"><span class="cs-mut cs-small">Looking for lobbies…</span></div></div></div></div>`;
    B.querySelectorAll('[data-mode]').forEach((e) => (e.onclick = () => { s.mode = e.dataset.mode; this.render(); }));
    B.querySelectorAll('[data-map]').forEach((e) => (e.onclick = () => { s.map = e.dataset.map; this.render(); }));
    B.querySelectorAll('[data-bot]').forEach((e) => (e.onclick = () => { s.bot = e.dataset.bot; this.render(); }));
    B.querySelectorAll('[data-host]').forEach((e) => (e.onclick = () => { s.host = e.dataset.host; this.render(); }));
    B.querySelectorAll('[data-wx]').forEach((e) => (e.onclick = () => { s.weather = e.dataset.wx; this.render(); }));
    B.querySelectorAll('canvas[data-mapprev]').forEach((c) => this.h.mapPreview(c, c.dataset.mapprev));
    $('#pEdit', B).onclick = () => this.openEditor(null);
    $('#pComm', B).onclick = () => this.communityMaps();
    const pet = $('#pEditThis', B); if (pet) pet.onclick = () => this.openEditor(MAPS[s.map].def);
    $('#pGo', B).onclick = () => { const rkd = s.host === 'ranked'; if (rkd && !RANKED_BOTS.includes(s.bot)) s.bot = 'hard';
      this.h.play({ mode: s.mode, map: s.map, bot: s.bot, host: true, solo: s.host === 'bots', pub: s.host === 'pub' || rkd, ranked: rkd, weather: rkd ? 'day' : s.weather || 'day' }); };
    const code = $('#pCode', B); const hash = location.hash.slice(1).toUpperCase(); if (/^[A-Z0-9]{5}$/.test(hash)) code.value = hash;
    $('#pJoin', B).onclick = () => { const c = code.value.trim().toUpperCase(); if (c.length === 5) this.h.play({ code: c, host: false }); };
    const myRR = ((this.P.d.rank || {}).rr) | 0, reg = myRegion();
    const fit = (l) => (l.region === reg ? 0 : 1000) + (l.ranked ? Math.abs((l.rr | 0) - myRR) : 500);   // your region first; ranked: the closest rating first
    const qr = $('#pQuick', B); if (qr) qr.onclick = () => {   // ranked matchmaking: the open ranked lobby nearest your rating in your region, else host one
      const best = (this.lobbies || []).filter((l) => l.ranked && (l.players | 0) < (l.max | 0) && Math.abs((l.rr | 0) - myRR) <= 400).sort((a, b) => fit(a) - fit(b))[0];
      if (best) this.h.play({ code: best.code, host: false }); else { s.host = 'ranked'; $('#pGo', B).click(); } };
    if (!this.lb) this.lb = this.h.lobbies((list) => { list = list.slice().sort((a, b) => fit(a) - fit(b)); this.lobbies = list; const el = $('#pList', this.root); if (!el) return;
      el.innerHTML = list.length ? '' : '<span class="cs-mut cs-small">No open lobbies right now: host one!</span>';
      for (const l of list) { const r = document.createElement('div'); r.className = 'cs-row'; r.style.marginBottom = '8px'; r.innerHTML = '<div style="flex:1;min-width:0"><b class="n" style="display:block;font-size:13px"></b><span class="cs-mut cs-small m"></span></div><button class="cs-btn sm">Join</button>';
        $('.n', r).textContent = String(l.name || 'Lobby').slice(0, 30); $('.m', r).textContent = `${l.ranked ? `🏆 RANKED ~${l.rr | 0} RR · ` : ''}${String(l.mode || '').slice(0, 7)} · ${(MAPS[l.map] || {}).short || ''} · ${l.players | 0}/${l.max | 0}${l.region ? ' · ' + String(l.region).slice(0, 2) + (l.region === myRegion() ? ' (near you)' : '') : ''}`;
        $('button', r).onclick = () => this.h.play({ code: l.code, host: false }); el.appendChild(r); } });
  }
  // ---- STORY: "Operation Ballin' Out", co-op missions (story.js / story_sim.js) ----
  // ---- maps you make: the editor, and everyone's published maps ----
  openEditor(def) {
    new MapEditor({ toast: this.h.toast,
      test: (d) => { try { const id = registerCustom(d); this.sel.map = id; this.sel.mode = 'dm'; this.h.play({ mode: 'dm', map: id, bot: 'normal', host: true, solo: true, pub: false, ranked: false, weather: 'day' }); } catch (e) { this.h.toast(e.message); } },
      publish: (d) => this.P.publishMap(cleanDef({ ...d, author: this.P.d.username || this.P.d.name || '' })),
      close: () => this.render() }, def);
  }
  communityMaps(sort = 'top') {
    const m = document.createElement('div'); m.className = 'cs cs-modal';
    m.innerHTML = `<div class="cs-card" style="width:min(820px,96vw)"><div class="cs-row" style="justify-content:space-between"><b style="font-size:18px">🌍 Community maps</b><button class="cs-btn alt sm" data-x>✕</button></div>
      <div class="cs-seg" style="margin:10px 0">${[['top', 'Most liked'], ['new', 'Newest'], ['played', 'Most played']].map(([k, n]) => `<button data-sort="${k}" class="${sort === k ? 'on' : ''}">${n}</button>`).join('')}</div>
      <div class="cs-h">On this device</div><div data-local></div><div class="cs-h">Published</div><div data-list><span class="cs-mut cs-small">Loading…</span></div></div>`;
    document.body.appendChild(m);
    const close = () => { m.remove(); this.render(); };
    $('[data-x]', m).onclick = close; m.onclick = (e) => { if (e.target === m) close(); };
    m.querySelectorAll('[data-sort]').forEach((b) => (b.onclick = () => { m.remove(); this.communityMaps(b.dataset.sort); }));
    const pick = (def, extra) => { try { const id = registerCustom(def, extra); this.sel.map = id; const md = MAPS[id].modes; if (!md.includes(this.sel.mode)) this.sel.mode = md.includes('5v5') ? '5v5' : 'dm'; this.tab = 'play'; close(); this.h.toast(`${def.name}: pick a mode and press GO`); } catch (e) { this.h.toast(e.message); } };
    const loc = localMaps();
    $('[data-local]', m).innerHTML = loc.length ? loc.map((d, i) => `<div class="cs-row" style="gap:8px;padding:6px 0;border-bottom:1px solid #ffffff12"><b style="flex:1">${esc(d.name)}</b><span class="cs-small cs-mut">${d.w}×${d.d} m</span>
      <button class="cs-btn sm" data-lp="${i}">Play</button><button class="cs-btn alt sm" data-le="${i}">Edit</button><button class="cs-btn alt sm" data-ld="${i}">Delete</button></div>`).join('') : '<div class="cs-small cs-mut">None yet: open the Map editor from the Play tab.</div>';
    m.querySelectorAll('[data-lp]').forEach((b) => (b.onclick = () => pick(loc[+b.dataset.lp])));
    m.querySelectorAll('[data-le]').forEach((b) => (b.onclick = () => { m.remove(); this.openEditor(loc[+b.dataset.le]); }));
    m.querySelectorAll('[data-ld]').forEach((b) => (b.onclick = () => { if (confirm('Delete this map from this device?')) { deleteLocal(loc[+b.dataset.ld].name); m.remove(); this.communityMaps(sort); } }));
    this.P.mapList(sort).then((rows) => {
      const L = $('[data-list]', m); if (!L) return;
      if (!rows.length) { L.innerHTML = `<div class="cs-small cs-mut">${this.P.cloud ? 'No published maps yet: be the first.' : 'Community maps need the game\'s online service.'}</div>`; return; }
      L.innerHTML = rows.map((r) => `<div class="cs-row" style="gap:8px;padding:6px 0;border-bottom:1px solid #ffffff12"><div style="flex:1"><b>${esc(r.name)}</b><div class="cs-small cs-mut">by ${esc(r.author || 'someone')} · 👍 ${r.likes | 0} · ▶ ${r.plays | 0}</div></div>
        <button class="cs-btn sm" data-op="${r.id}">Play</button><button class="cs-btn alt sm" data-ol="${r.id}">👍</button><button class="cs-btn alt sm" data-or="${r.id}">Remix</button>${r.mine ? `<button class="cs-btn alt sm" data-od="${r.id}">Delete</button>` : `<button class="cs-btn alt sm" data-ox="${r.id}" title="Report">⚑</button>`}</div>`).join('');
      const get = (id) => this.P.mapGet(+id).then((d) => { if (!d) throw new Error('That map is gone'); return d; });
      L.querySelectorAll('[data-op]').forEach((b) => (b.onclick = () => get(b.dataset.op).then((d) => { this.P.mapPlayed(+b.dataset.op); pick(d, { cid: +b.dataset.op }); }).catch((e) => this.h.toast(e.message))));
      L.querySelectorAll('[data-ol]').forEach((b) => (b.onclick = () => this.P.mapLike(+b.dataset.ol).then((n) => { b.textContent = '👍 ' + (n | 0); b.disabled = true; }).catch((e) => this.h.toast(e.message))));
      L.querySelectorAll('[data-or]').forEach((b) => (b.onclick = () => get(b.dataset.or).then((d) => { m.remove(); this.openEditor({ ...d, name: (d.name + ' remix').slice(0, 28) }); }).catch((e) => this.h.toast(e.message))));
      L.querySelectorAll('[data-od]').forEach((b) => (b.onclick = () => { if (confirm('Unpublish this map?')) this.P.mapDelete(+b.dataset.od).then(() => { m.remove(); this.communityMaps(sort); }).catch((e) => this.h.toast(e.message)); }));
      L.querySelectorAll('[data-ox]').forEach((b) => (b.onclick = () => { if (confirm('Report this map as offensive or broken?')) this.P.mapReport(+b.dataset.ox).then(() => { b.disabled = true; this.h.toast('Reported: thanks'); }).catch((e) => this.h.toast(e.message)); }));
    }).catch((e) => { const L = $('[data-list]', m); if (L) L.innerHTML = `<div class="cs-small cs-mut">${esc(e.message || e)}</div>`; });
  }
  tab_story(B) {
    let sp = { unlocked: 0, best: {}, chars: {} }; try { sp = Object.assign(sp, JSON.parse(localStorage.getItem('cs:story:v1') || '{}')); } catch (e) { /* private mode */ }
    const s = this.story || (this.story = { mission: Math.min(sp.unlocked, MISSIONS.length - 1), diff: 'normal', char: (() => { try { return localStorage.getItem('cs:story:char') || 'ricky'; } catch (e) { return 'ricky'; } })(), host: 'solo' });
    const stars = (n) => '★'.repeat(n) + '☆'.repeat(3 - n);
    const C = CHARACTERS[s.char], M = MISSIONS[s.mission];
    let saved = null; try { saved = JSON.parse(localStorage.getItem('cs:story:camp') || 'null'); } catch (e) { saved = null; }
    if (saved && !MISSIONS[saved.mission]) saved = null;
    B.innerHTML = `<div style="display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:22px" class="cs-story">
      <div><div class="cs-sec">Operation Ballin' Out · a four-player co-op campaign · ${this.P.admin ? MISSIONS.length : Math.min(sp.unlocked, MISSIONS.length)}/${MISSIONS.length} levels${this.P.admin ? ' · ADMIN TEST MODE: all missions unlocked' : ''}</div>
        ${saved ? `<div class="cs-panel2" style="margin-bottom:10px;border-color:#f2a33a"><h3>Continue</h3><div class="bd cs-row"><span style="flex:1">Chapter ${MISSIONS[saved.mission].chapterIndex + 1} · ${esc(MISSIONS[saved.mission].name)}${saved.obj ? ` · checkpoint ${saved.obj + 1}` : ''} <span class="cs-mut cs-small">(${esc((STORY_DIFF[saved.diff] || {}).name || '')}, as ${esc((CHARACTERS[saved.char] || {}).short || '')})</span></span><button class="cs-btn" id="sCont">CONTINUE</button></div></div>` : ''}
        ${CHAPTERS.map((c, ci) => `<div class="cs-panel2" style="margin-bottom:10px"><h3>Chapter ${ci + 1}: ${esc(c.name)}</h3><div class="bd" style="display:flex;gap:8px;flex-wrap:wrap">
          ${c.missions.map((m) => { const i = MISSIONS.findIndex((x) => x.id === m.id), locked = !this.P.admin && i > sp.unlocked; return `<button class="cs-btn ${s.mission === i ? '' : 'alt'} sm" data-mis="${i}" ${locked ? 'disabled style="opacity:.4"' : ''}>${locked ? '🔒 ' : ''}${i + 1}. ${esc(m.name)} <span style="color:#f2a33a">${stars(sp.best[i] || 0)}</span></button>`; }).join('')}</div></div>`).join('')}</div>
      <div><div class="cs-panel2"><h3>Mission ${s.mission + 1}: ${esc(M.name)}</h3><div class="bd cs-small">${M.objectives.map((o, k) => `<div>${k + 1}. ${esc(o.hint)}</div>`).join('')}</div></div>
        <div class="cs-sec">Your character</div><div class="cs-seg" style="flex-wrap:wrap">${SQUAD.map((k) => `<button data-ch="${k}" class="${s.char === k ? 'on' : ''}">${esc(CHARACTERS[k].short)}</button>`).join('')}</div>
        <div class="cs-panel2" style="margin-top:8px"><h3>${esc(C.name)} <span class="cs-mut cs-small">· ${esc(C.role)}</span></h3><div class="bd cs-small"><div class="cs-mut">${esc(C.bio)}</div>
          <div style="margin-top:6px">${C.ability ? `<b>G · ${esc(C.ability.name)}:</b> ${esc(C.ability.desc)}` : C.sidearm ? `<b>${esc(C.sidearm.name)}:</b> ${esc(C.sidearm.note)}` : ''}</div>
          <div class="cs-mut" style="margin-top:4px">Missions played as ${esc(C.short)}: ${sp.chars[s.char] | 0}. Free characters are played by AI squadmates.</div></div></div>
        <div class="cs-sec">Difficulty</div><div class="cs-seg">${Object.entries(STORY_DIFF).map(([k, d]) => `<button data-sd="${k}" class="${s.diff === k ? 'on' : ''}">${esc(d.name)}</button>`).join('')}</div>
        <div class="cs-sec">Lobby</div><div class="cs-seg">${[['solo', 'Solo + AI squad'], ['coop', 'Host co-op (invite)']].map(([k, n]) => `<button data-sh="${k}" class="${s.host === k ? 'on' : ''}">${n}</button>`).join('')}</div>
        <div class="cs-small cs-mut" style="margin-top:6px">Friends join with your invite code on the Play tab. You keep the campaign progress; everyone keeps their own gun XP.</div>
        <div class="cs-small cs-mut" style="margin-top:6px">Levels flow into each other without menus; you come back here (with your party) at the end of each chapter.</div>
        <div style="margin-top:16px"><button class="cs-go" id="sGo">START</button></div></div></div>`;
    B.querySelectorAll('[data-mis]').forEach((e) => (e.onclick = () => { if (!e.disabled) { s.mission = +e.dataset.mis; this.render(); } }));
    B.querySelectorAll('[data-ch]').forEach((e) => (e.onclick = () => { s.char = e.dataset.ch; try { localStorage.setItem('cs:story:char', s.char); } catch (er) { /* private mode */ } this.render(); }));
    B.querySelectorAll('[data-sd]').forEach((e) => (e.onclick = () => { s.diff = e.dataset.sd; this.render(); }));
    B.querySelectorAll('[data-sh]').forEach((e) => (e.onclick = () => { s.host = e.dataset.sh; this.render(); }));
    $('#sGo', B).onclick = () => this.h.play({ story: { mission: s.mission, diff: s.diff, host: s.char }, bot: STORY_DIFF[s.diff].bot, host: true, solo: s.host === 'solo', pub: false });
    const cont = $('#sCont', B); if (cont) cont.onclick = () => this.h.play({ story: { mission: saved.mission, obj: saved.obj | 0, diff: saved.diff || 'normal', host: saved.char || s.char, runId: saved.runId }, bot: (STORY_DIFF[saved.diff] || STORY_DIFF.normal).bot, host: true, solo: s.host === 'solo', pub: false });
  }
  // ---- INVENTORY ----
  tab_inv(B) {
    const P = this.P, f = this.invFilter || 'all', rk = (it) => { const i = itemInfo(it); return i ? i.tier * 1e7 + i.value : -1; };
    const items = P.d.inventory.slice().sort((a, b) => rk(b) - rk(a) || (b.t || 0) - (a.t || 0));   // always highest rarity first, then value, then newest
    const kinds = { all: 'All', skin: 'Weapons', knife: 'Knives ★', agent: 'Agents', emote: 'Emotes', sticker: 'Stickers' };
    const shown = items.filter((i) => f === 'all' || (ITEM_BY_ID[i.def] || {}).kind === f);
    const eq = (uid) => ['T', 'CT'].filter((t) => Object.values(P.d.equipped[t] || {}).includes(uid)).join('+');
    const tu = this.tu;   // trade-up mode: a Set of picked uids
    const tuTier = tu && tu.size ? (ITEM_BY_ID[P.d.inventory.find((i) => tu.has(i.uid)).def] || {}).tier : null;
    B.innerHTML = `${tu ? `<div class="cs-card" style="border-color:#f2a33a;margin-bottom:10px"><div class="cs-row"><b>📜 Trade-up contract · ${tu.size}/10</b><span class="cs-small cs-mut" style="margin-left:8px">10 case weapon skins of the same grade become 1 skin of the next grade from one of their cases (average float; a Tally kill counter if all 10 have one)</span><span style="flex:1"></span>
        <button class="cs-btn sm" id="tuGo" ${tu.size === 10 ? '' : 'disabled'}>Sign contract</button><button class="cs-btn sm alt" id="tuX">Cancel</button></div></div>` : ''}
      <div class="cs-row">${Object.entries(kinds).map(([k, n]) => `<button class="cs-btn sm ${f === k ? '' : 'alt'}" data-f="${k}">${n}</button>`).join('')}${tu ? '' : '<button class="cs-btn sm alt" id="tuOn">📜 Trade-up</button>'}<span style="flex:1"></span>
      <label class="cs-small cs-mut">CT pistol <select id="iPist"><option value="usp">USP-Shh</option><option value="p2000">P2Grand</option></select></label>
      <label class="cs-small cs-mut">CT rifle <select id="iRif"><option value="m4a4">M4A4 Freedom Stick</option><option value="m4a1s">M4A1-Shh</option></select></label></div>
      <div class="cs-sec">${shown.length} items</div><div class="cs-tiles">${shown.slice().sort((a, b) => ((ITEM_BY_ID[b.def] || {}).tier - (ITEM_BY_ID[a.def] || {}).tier) || (b.t - a.t)).map((i) => itemCard(i, '', eq(i.uid))).join('') || '<div class="cs-mut">Nothing yet. Open cases with coins you earn by playing.</div>'}</div>`;
    paintAll(B, items);
    B.querySelectorAll('[data-f]').forEach((e) => (e.onclick = () => { this.invFilter = e.dataset.f; this.render(); }));
    const ps = $('#iPist', B), rs = $('#iRif', B); ps.value = P.d.settings.ctPistol || 'usp'; rs.value = P.d.settings.ctRifle || 'm4a4';
    ps.onchange = () => { P.d.settings.ctPistol = ps.value; P.changed(); }; rs.onchange = () => { P.d.settings.ctRifle = rs.value; P.changed(); };
    B.querySelectorAll('[data-uid]').forEach((e) => {
      if (!tu) { e.onclick = () => this.itemModal(e.dataset.uid); return; }
      const it = P.d.inventory.find((i) => i.uid === e.dataset.uid), ok = it && P.tradeEligible(it) && (tuTier == null || (ITEM_BY_ID[it.def] || {}).tier === tuTier);
      e.style.opacity = tu.has(e.dataset.uid) ? '1' : ok ? '.85' : '.3'; if (tu.has(e.dataset.uid)) e.style.outline = '3px solid #f2a33a';
      e.onclick = () => { if (tu.has(e.dataset.uid)) tu.delete(e.dataset.uid); else if (ok && tu.size < 10) tu.add(e.dataset.uid); this.render(); };
    });
    const on = $('#tuOn', B); if (on) on.onclick = () => { this.tu = new Set(); this.invFilter = 'skin'; this.render(); };
    const x = $('#tuX', B); if (x) x.onclick = () => { this.tu = null; this.render(); };
    const go = $('#tuGo', B); if (go) go.onclick = async () => { go.disabled = true;
      try { const it = await P.tradeUp([...tu]); this.tu = null; this.h.sound('rare'); this.h.toast('Trade-up: ' + itemInfo(it).label); this.render(); }
      catch (e) { this.h.toast(e.message || 'Trade-up failed'); go.disabled = false; } };
  }
  stickerModal(it, info) {
    const P = this.P, m = document.createElement('div'); m.className = 'cs cs-modal';
    const targets = P.d.inventory.filter((x) => (ITEM_BY_ID[x.def] || {}).kind === 'skin' && !x.listed && (x.stk || []).length < 4);
    m.innerHTML = `<div class="cs-card" style="max-width:640px"><div class="cs-row"><b style="font-size:18px;color:${info.rarity.color}">${esc(info.label)}</b><span style="flex:1"></span><button class="cs-btn alt sm" data-x>✕</button></div>
      <canvas width="200" height="200" id="stkC" style="display:block;margin:10px auto"></canvas>
      <div class="cs-small cs-mut">Apply it to one of your weapon skins (up to 4 stickers each). Applying uses the sticker up; scrape it later to wear it down or peel it off.</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px;margin-top:8px;max-height:300px;overflow:auto">${targets.map((x) => `<button class="cs-btn sm alt" data-apply="${x.uid}">${esc(itemInfo(x).label)} (${(x.stk || []).length}/4)</button>`).join('') || '<span class="cs-mut cs-small">No weapon skins to put it on.</span>'}</div></div>`;
    document.body.appendChild(m); drawItem($('#stkC', m), it);
    const close = () => m.remove(); $('[data-x]', m).onclick = close; m.onclick = (e) => { if (e.target === m) close(); };
    m.querySelectorAll('[data-apply]').forEach((b) => (b.onclick = async () => { try { await P.applySticker(b.dataset.apply, it.uid); this.h.sound('reveal'); this.h.toast('Sticker applied'); close(); this.render(); } catch (e) { this.h.toast(e.message || 'Could not apply'); } }));
  }
  itemModal(uid) {
    const P = this.P, it = P.d.inventory.find((x) => x.uid === uid); if (!it) return;
    const info = itemInfo(it), m = document.createElement('div'); m.className = 'cs cs-modal';
    if (info.kind === 'emote') return this.emoteModal(it, info);
    if (info.kind === 'sticker') return this.stickerModal(it, info);
    const slotKey = info.kind === 'agent' ? 'agent' : info.kind === 'knife' ? 'knife' : info.weapon;
    const teams = info.kind === 'agent' ? (AGENT_BY_ID[info.weapon].team === 'any' ? ['T', 'CT'] : [AGENT_BY_ID[info.weapon].team]) : info.kind === 'knife' ? ['T', 'CT'] : ['T', 'CT'].filter((t) => forTeam(info.weapon, t));
    m.innerHTML = `<div class="cs-card"><div class="cs-row"><b style="font-size:18px;color:${info.rarity.color}">${esc(info.label)}</b><span style="flex:1"></span><button class="cs-btn alt sm" data-x>✕</button></div>
      <div class="cs-row" style="margin-top:8px"><button class="cs-btn sm" data-vw="3d">3D</button><button class="cs-btn alt sm" data-vw="card">Card</button><span style="flex:1"></span><button class="cs-btn alt sm" data-png style="display:none">Save card image</button></div>
      <div data-card style="display:none;padding:14px 0"></div>
      <canvas width="560" height="${info.kind === 'agent' ? 420 : 280}" class="cs-view" style="width:100%;height:${info.kind === 'agent' ? 'min(420px,52vh)' : 'min(280px,34vh)'};margin:10px 0;border-radius:10px"></canvas>
      <div class="cs-small cs-mut" style="text-align:center;margin:-6px 0 6px">drag to turn · scroll or pinch to zoom</div>
      <div class="cs-small cs-mut">${esc(info.rarity.name)}${info.wear ? ` · ${esc(info.wear.name)} · float ${it.float.toFixed(5)} · pattern ${it.seed}` : ''}${it.st ? ` · Tally kills: ${it.kills | 0}` : ''} · worth ~${info.value} coins</div>
      ${(it.stk || []).length ? `<div class="cs-small cs-mut" style="margin-top:10px">Stickers: ${(it.stk || []).map((k, i) => `${esc((itemInfo({ def: k.d }) || {}).finish || '?')} (${Math.round((1 - (k.w || 0)) * 100)}%) <button class="cs-btn sm alt" data-scrape="${i}">Scrape</button>`).join(' · ')}</div>` : ''}
      <div class="cs-row" style="margin-top:12px">${teams.map((t) => `<button class="cs-btn sm" data-eq="${t}">Equip ${t === 'T' ? 'Terrorist' : 'Counter-Terrorist'}</button>`).join('')}
        ${P.signedIn && (P.nftcfg || {}).on ? (it.nft ? '<span class="cs-chip">◎ NFT · vaulted</span>' : it.mint ? `<span class="cs-chip">◎ NFT ${esc(it.mint)}</span>` : '<button class="cs-btn alt sm" data-mint>◎ Mint as NFT</button>') : ''}
        <button class="cs-btn alt sm" data-sell>Sell instantly (${Math.round(info.value * 0.8)} coins)</button>
        ${P.signedIn ? (it.listed ? '<button class="cs-btn alt sm" data-unlist>Remove listing</button>' : '<input type="number" min="1" id="lp" placeholder="price" style="width:100px"><button class="cs-btn alt sm" data-list>List on market</button>') : ''}</div></div>`;
    document.body.appendChild(m);
    const v = viewer($('canvas', m), it); if (!v) drawItem($('canvas', m), it);
    const close = () => { m.remove(); removeEventListener('keydown', esc1); try { if (v) v.stop(); } catch (e) { /* the viewer's clean-up can never keep the window open */ } };
    const esc1 = (e) => { if (e.key === 'Escape') close(); }; addEventListener('keydown', esc1);
    // 3D model or collector's card
    m.querySelectorAll('[data-vw]').forEach((b) => (b.onclick = () => {
      const card = b.dataset.vw === 'card';
      m.querySelectorAll('[data-vw]').forEach((x) => x.classList.toggle('alt', x !== b));
      $('canvas', m).style.display = card ? 'none' : ''; $('[data-card]', m).style.display = card ? '' : 'none'; $('[data-png]', m).style.display = card ? '' : 'none';
      const hint = $('canvas', m).nextElementSibling; if (hint) hint.style.display = card ? 'none' : '';
      if (card && !$('[data-card]', m).firstChild) cardInto($('[data-card]', m), it);
    }));
    const mb = $('[data-mint]', m); if (mb) mb.onclick = async () => {
      if (!P.wallet) { this.h.toast('Create your wallet first: Profile > Wallet'); return; }
      if (!confirm(`Mint ${info.label} as an NFT to your wallet? It stays yours to equip, but from then on it trades on-chain, not in the game market.`)) return;
      try {
        const c = await cardImage(it); if (!c) throw new Error('Could not draw the card');
        await P.uploadCard(uid, await new Promise((res) => c.toBlob(res, 'image/png')));
        const r = await P.mintNft(uid); this.h.toast('NFT ' + (r.status || 'queued') + ': it lands in your wallet shortly'); close(); this.render();
      } catch (e) { this.h.toast(e.message); }
    };
    $('[data-png]', m).onclick = async () => { const c = await cardImage(it); if (!c) return; const a = document.createElement('a'); a.download = info.label.replace(/[^\w-]+/g, '_') + '.png'; a.href = c.toDataURL('image/png'); a.click(); };
    m.onclick = (e) => { if (e.target === m) close(); };
    $('[data-x]', m).onclick = close;
    m.querySelectorAll('[data-scrape]').forEach((b) => (b.onclick = async () => { try { const left = await P.scrapeSticker(uid, +b.dataset.scrape); this.h.toast(left ? 'Scraped' : 'Sticker peeled off'); close(); this.itemModal(uid); } catch (e) { this.h.toast(e.message || 'Could not scrape'); } }));
    m.querySelectorAll('[data-eq]').forEach((b) => (b.onclick = () => { P.equip(b.dataset.eq, slotKey, uid); this.h.toast('Equipped'); close(); this.render(); }));
    $('[data-sell]', m).onclick = async () => { if (!confirm('Sell ' + info.label + '?')) return; try { await P.sell(uid); this.h.toast('Sold'); } catch (e) { this.h.toast(e.message); } close(); this.render(); };
    const lb = $('[data-list]', m); if (lb) lb.onclick = async () => { const p = +$('#lp', m).value; if (!(p > 0)) return; try { await P.listItem(uid, p); this.h.toast('Listed'); } catch (e) { this.h.toast(e.message); } close(); this.render(); };
    const ub = $('[data-unlist]', m); if (ub) ub.onclick = async () => { try { await P.unlistItem(uid); } catch (e) { this.h.toast(e.message); } close(); this.render(); };
  }
  emoteModal(it, info) {
    const P = this.P, m = document.createElement('div'), w = P.wheel(); m.className = 'cs cs-modal';
    m.innerHTML = `<div class="cs-card"><div class="cs-row"><b style="font-size:18px">${esc(info.finish)}</b><span style="flex:1"></span><button class="cs-btn alt sm" data-x>✕</button></div>
      <canvas width="420" height="420" class="cs-view" style="width:min(420px,100%);height:min(420px,52vh);display:block;margin:10px auto;border-radius:10px"></canvas>
      <div class="cs-mut cs-small">In a match press <b>T</b>, then 1-4. Everyone sees it; your camera pulls back while it plays.</div>
      <div class="cs-row" style="margin-top:10px">${[0, 1, 2, 3].map((k) => `<button class="cs-btn sm ${w[k] === info.weapon ? '' : 'alt'}" data-slot="${k}">Wheel ${k + 1}: ${esc((EMOTE_BY_ID[w[k]] || {}).name || 'empty')}</button>`).join('')}</div>
      <div class="cs-row" style="margin-top:8px"><button class="cs-btn alt sm" data-sell>Sell (${Math.round(info.value * 0.8)} coins)</button></div></div>`;
    document.body.appendChild(m);
    const lo = P.loadoutFor('T'), perf = AGENT_BY_ID[lo.agent] || AGENT_BY_ID.a_t_default;   // performed by your own outfit
    const v = viewer($('canvas', m), it, { performer: { look: perf.look, team: perf.team } }); if (!v) drawItem($('canvas', m), it);
    const rm0 = m.remove.bind(m); m.remove = () => { rm0(); try { if (v) v.stop(); } catch (e) { /* never keeps the window open */ } };
    $('[data-x]', m).onclick = () => m.remove(); m.onclick = (e) => { if (e.target === m) m.remove(); };
    m.querySelectorAll('[data-slot]').forEach((b) => (b.onclick = () => { P.setWheel(+b.dataset.slot, info.weapon); this.h.toast('On your emote wheel'); m.remove(); }));
    $('[data-sell]', m).onclick = async () => { if (!confirm('Sell ' + info.finish + '?')) return; try { await P.sell(it.uid); } catch (e) { this.h.toast(e.message); } m.remove(); this.render(); };
  }
  // ---- FREE BATTLE PASS ----
  tab_pass(B) {
    const P = this.P, s2 = this.season !== 1, SP = s2 ? PASS2 : PASS, lv = s2 ? P.seasonLevel : P.level, xpNow = s2 ? (P.d.sxp || 0) : P.d.xp, got = new Set((s2 ? P.d.pass2 : P.d.pass) || []);
    const prev = (lv - 1) ** 2 * 100, need = lv ** 2 * 100;
    const fake = SP.tiers.map((t) => ({ uid: 'p' + t.tier, def: t.def, float: 0.05, seed: t.tier * 37, st: false }));
    const ready = SP.tiers.filter((t) => t.tier <= lv && !got.has(t.tier)).length;
    B.innerHTML = `<div class="cs-seg" style="margin-bottom:10px"><button data-season="2" class="${s2 ? 'on' : ''}">Season 2: Hot Garbage Summer</button><button data-season="1" class="${s2 ? '' : 'on'}">Season 1</button></div>
      <div class="cs-card"><div class="cs-row"><b style="font-size:20px">🎖 ${s2 ? 'SEASON 2 PASS' : 'FREE BATTLE PASS'}</b><span class="cs-chip">100% free · no premium track · nothing to buy</span><span style="flex:1"></span>
        ${ready ? `<button class="cs-btn" id="pAll">CLAIM ALL (${ready})</button>` : ''}</div>
      <div class="cs-mut cs-small" style="margin:6px 0">${s2 ? 'Season levels come from XP earned this season (it started at 0 for everyone). Season 1 rewards stay claimable. ' : ''}Every level you reach with XP unlocks a reward: weapon skins, emotes, outfits, and two knives (level 25 and 50). XP comes from playing: kills, rounds, wins, quests.</div>
      <div class="cs-row"><b>${s2 ? 'Season level' : 'Level'} ${lv}</b><div class="cs-bar" style="flex:1"><i style="width:${Math.round((xpNow - prev) / (need - prev) * 100)}%"></i></div><span class="cs-mut cs-small">${xpNow - prev} / ${need - prev} XP</span></div></div>
      <div class="cs-grid" style="margin-top:12px">${SP.tiers.map((t, k) => { const info = itemInfo(fake[k]); const st = got.has(t.tier) ? 'claimed' : t.tier <= lv ? 'ready' : 'locked';
        return `<div class="cs-card cs-item" style="${st === 'locked' ? 'opacity:.55' : ''}"><span class="cs-tag">LV ${t.tier}</span><canvas width="200" height="80" data-draw="${fake[k].uid}"></canvas>
          <div class="n">${esc(info.wpn)} | ${esc(info.finish)}</div><div class="w">${esc(info.kind === 'skin' ? 'Weapon skin' : info.kind === 'knife' ? '★ Knife' : info.kind === 'agent' ? 'Outfit' : 'Emote')}</div>
          <div class="cs-rar" style="background:${info.rarity.color}"></div>
          <div style="margin-top:6px">${st === 'ready' ? `<button class="cs-btn sm" data-claim="${t.tier}">CLAIM</button>` : `<span class="cs-mut cs-small">${st === 'claimed' ? '✓ claimed' : '🔒 level ' + t.tier}</span>`}</div></div>`; }).join('')}</div>`;
    paintAll(B, fake);
    B.querySelectorAll('[data-season]').forEach((b) => (b.onclick = () => { this.season = +b.dataset.season; this.render(); }));
    const claim = async (t) => { try { const it = await (s2 ? P.claimPass2(t) : P.claimPass(t)); return it; } catch (e) { this.h.toast(e.message); return null; } };
    B.querySelectorAll('[data-claim]').forEach((b) => (b.onclick = async () => { b.disabled = true; const it = await claim(+b.dataset.claim); if (it) { this.h.sound('reveal'); this.h.toast('Unlocked: ' + itemInfo(it).label); } this.render(); }));
    const all = $('#pAll', B); if (all) all.onclick = async () => { all.disabled = true; for (const t of SP.tiers) if (t.tier <= lv && !((s2 ? P.d.pass2 : P.d.pass) || []).includes(t.tier)) await claim(t.tier); this.h.sound('rare'); this.render(); };
  }
  // ---- CRATES ----
  tab_crates(B) {
    const list = CRATES.filter((c) => !c.hidden);
    B.innerHTML = `<div class="cs-row"><div class="cs-sec" style="margin:0">${list.length} cases</div><span style="flex:1"></span><span class="cs-mut cs-small">Opened with coins you earn by playing · odds shown on every case · no real money, ever</span></div>
      <div class="cs-tiles" style="grid-template-columns:repeat(auto-fill,minmax(190px,1fr));margin-top:12px">${list.map((c) => `<div class="cs-case" data-see="${c.id}"><canvas width="300" height="150"></canvas><b>${esc(c.name)}</b><span>🪙 ${c.price}</span></div>`).join('')}</div>`;
    B.querySelectorAll('[data-see]').forEach((e) => { drawCase($('canvas', e), CRATES.find((c) => c.id === e.dataset.see)); e.onclick = () => this.contents(e.dataset.see); });
  }
  contents(id) {
    const c = CRATES.find((x) => x.id === id), m = document.createElement('div'); m.className = 'cs cs-modal';
    const fake = c.items.slice().sort((a, b) => b.tier - a.tier).map((d, k) => ({ uid: 'c' + k, def: d.id, float: 0.06, seed: 7, st: false }));
    m.innerHTML = `<div class="cs-card" style="width:min(1040px,96vw);padding:0"><div class="cs-row" style="padding:14px 18px;border-bottom:1px solid #2e343d"><b style="font-size:18px;letter-spacing:.04em">${esc(c.name)}</b><span class="cs-mut cs-small">${esc(c.desc)}</span><span style="flex:1"></span><button class="cs-btn alt sm" data-x>✕</button></div>
      <div class="cs-cols" style="display:grid;grid-template-columns:240px 1fr;gap:18px;padding:18px"><div><canvas width="300" height="150" style="width:100%"></canvas>
        <div style="margin:10px 0">${crateOdds(c).map((o) => `<div class="cs-row cs-small" style="margin:3px 0"><i style="width:10px;height:10px;border-radius:2px;background:${o.color};display:inline-block"></i>${esc(o.name)}<span style="flex:1"></span>${o.pct < 1 ? o.pct.toFixed(2) : o.pct.toFixed(1)}%</div>`).join('')}</div>
        <button class="cs-go" style="width:100%;justify-content:center;font-size:16px;padding:12px" data-open>UNLOCK · 🪙 ${c.price}</button><div class="cs-small cs-mut" style="margin-top:8px">You have 🪙 ${this.P.d.coins.toLocaleString()}</div></div>
      <div style="max-height:62vh;overflow:auto"><div class="cs-tiles">${fake.map((i) => itemCard(i)).join('')}</div></div></div></div>`;
    document.body.appendChild(m); paintAll(m, fake); drawCase($('canvas', m), c);
    $('[data-x]', m).onclick = () => m.remove(); m.onclick = (e) => { if (e.target === m) m.remove(); };
    $('[data-open]', m).onclick = () => { m.remove(); this.openCrate(id); };
  }
  async openCrate(id) {
    const c = CRATES.find((x) => x.id === id);
    let item; try { item = await this.P.openCrate(id); } catch (e) { this.h.toast(e.message); return; }
    const m = document.createElement('div'); m.className = 'cs cs-modal';
    const N = 48, WIN = 40, filler = [];
    for (let k = 0; k < N; k++) { const pool = c.items.filter((i) => i.tier === (Math.random() < 0.8 ? Math.min(...c.items.map((x) => x.tier)) : c.items[Math.floor(Math.random() * c.items.length)].tier)); const d = pool[Math.floor(Math.random() * pool.length)] || c.items[0]; filler.push({ uid: 'f' + k, def: d.id, float: Math.random(), seed: k, st: false }); }
    filler[WIN] = item;
    m.innerHTML = `<div class="cs-card" style="width:min(760px,96vw)"><b>${esc(c.name)}</b><div class="cs-reel" style="margin-top:10px"><div class="strip">${filler.map((it) => { const inf = itemInfo(it); return `<div class="cell" style="border-color:${inf.rarity.color};background:radial-gradient(ellipse at 50% 45%,${inf.rarity.color}40,transparent 70%),#1d2128"><canvas width="260" height="160" data-draw="${esc(it.uid)}"></canvas><div>${esc(inf.wpn)}</div><div class="cs-mut">${esc(inf.finish)}</div></div>`; }).join('')}</div><div class="mark"></div></div>
      <div id="won" style="margin-top:12px;min-height:60px"></div></div>`;
    document.body.appendChild(m); paintAll(m, filler);
    const strip = $('.strip', m), reel = $('.cs-reel', m), { cell, target } = reelTarget(WIN, reel.clientWidth, strip.children[0], strip.children[1], Math.random());
    let t0 = performance.now(); const dur = 5200; this.h.sound('tick');
    let lastCell = -1;
    const anim = (now) => {
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 4), x = target * e;
      strip.style.transform = `translateX(${-x}px)`;
      const ci = Math.floor((x + reel.clientWidth / 2) / cell); if (ci !== lastCell) { lastCell = ci; this.h.sound('tick'); }
      if (k < 1) requestAnimationFrame(anim);
      else { const inf = itemInfo(item); this.h.sound(inf.rarity.key === 'mythic' || inf.rarity.key === 'funny' || inf.rarity.key === 'legendary' || inf.rarity.key === 'epic' ? 'rare' : 'reveal');
        $('#won', m).innerHTML = `<div class="cs-row"><b style="font-size:20px;color:${inf.rarity.color}">${esc(inf.label)}</b></div><div class="cs-mut cs-small">${esc(inf.rarity.name)}${inf.wear ? ' · ' + esc(inf.wear.name) + ' · float ' + item.float.toFixed(4) : ''}</div>
          <div class="cs-row" style="margin-top:10px"><button class="cs-btn" data-again>OPEN ANOTHER · 🪙 ${c.price}</button><button class="cs-btn alt" data-x>DONE</button></div>`;
        $('[data-x]', m).onclick = () => { m.remove(); this.render(); }; $('[data-again]', m).onclick = () => { m.remove(); this.openCrate(id); }; }
    };
    requestAnimationFrame(anim);
  }
  // ---- MARKET ----
  async tab_market(B) {
    const P = this.P;
    if (!P.cloud) { B.innerHTML = `<div class="cs-card"><b>Player market needs accounts</b><div class="cs-mut" style="margin-top:6px">This copy of the game runs with local profiles only. You can still sell items instantly from your inventory (80% of their value). The owner can switch on free accounts (Supabase) to enable trading between players.</div></div>`; return; }
    if (!P.signedIn) { B.innerHTML = `<div class="cs-card"><b>Sign in to trade</b><div class="cs-mut" style="margin:6px 0">Buy and sell skins with other players for coins (5% market fee).</div><button class="cs-btn" id="mGo">Sign in / create account</button></div>`; $('#mGo', B).onclick = () => { this.tab = 'profile'; this.render(); }; return; }
    B.innerHTML = '<div class="cs-mut">Loading the market…</div>';
    let m; try { m = await P.market(); } catch (e) { B.innerHTML = `<div class="cs-mut">Market unavailable: ${esc(e.message)}</div>`; return; }
    const meId = P.sess && P.sess.user && P.sess.user.id;
    const players = (m.players || []).map((l) => ({ uid: 'L' + l.id, def: l.def, float: l.float, seed: l.seed, st: l.st, lid: l.id, price: l.price, seller: l.seller_name, mine: l.seller === meId })).filter((i) => ITEM_BY_ID[i.def]);
    const house = (m.house || []).map((l) => ({ uid: 'H' + l.id, def: l.def, float: l.float, seed: l.seed, st: l.st, hid: l.id, price: l.price, seller: 'The House' })).filter((i) => ITEM_BY_ID[i.def]);
    const kinds = [['all', 'All'], ['skin', 'Skins'], ['knife', 'Knives'], ['agent', 'Outfits'], ['emote', 'Emotes']], f = this.mFilter || 'all';
    const pass = (i) => f === 'all' || ITEM_BY_ID[i.def].kind === f;
    const price = (i) => ` · <b style="color:#7ed957">🪙 ${i.price.toLocaleString()}</b>`;
    B.innerHTML = `${poolCard(m.pool)}
      <div class="cs-row" style="margin:14px 0 8px">${kinds.map(([k, n]) => `<button class="cs-btn sm ${k === f ? '' : 'alt'}" data-mf="${k}">${n}</button>`).join('')}</div>
      <div class="cs-sec">From players · ${players.filter(pass).length}</div>
      <div class="cs-mut cs-small" style="margin-bottom:8px">Prices set by players. 5% of each sale goes into today's prize pool.</div>
      <div class="cs-grid">${players.filter(pass).map((i) => itemCard(i, price(i) + (i.mine ? ' · <span class="cs-mut">yours</span>' : ''))).join('') || '<div class="cs-mut">Nothing listed by players right now: list something from your inventory.</div>'}</div>
      <div class="cs-sec" style="margin-top:18px">The House · ${house.filter(pass).length}</div>
      <div class="cs-mut cs-small" style="margin-bottom:8px">Always stocked, restocked every half hour. Priced by rarity, wear, how rare it is among players and how much it has been selling. Everything you spend here goes into today's prize pool.</div>
      <div class="cs-grid">${house.filter(pass).map((i) => itemCard(i, price(i))).join('')}</div>`;
    paintAll(B, players.concat(house));
    B.querySelectorAll('[data-mf]').forEach((b) => (b.onclick = () => { this.mFilter = b.dataset.mf; this.render(); }));
    B.querySelectorAll('[data-uid]').forEach((e) => (e.onclick = async () => {
      const it = players.find((x) => x.uid === e.dataset.uid) || house.find((x) => x.uid === e.dataset.uid); if (!it) return;
      if (it.mine) return this.h.toast('That one is yours (remove it from your inventory screen).');
      if (!confirm(`Buy ${itemInfo(it).label} from ${it.seller || 'a player'} for ${it.price.toLocaleString()} coins?`)) return;
      try { if (it.hid) await P.houseBuy(it.hid); else await P.buyListing(it.lid); this.h.toast('Bought!'); this.h.sound('reveal'); } catch (err) { this.h.toast(err.message); }
      this.render();
    }));
  }
  // ---- FRIENDS: add by Name#1234, accept, trade items and coins, send coins ----
  async tab_friends(B) {
    const P = this.P;
    if (!P.signedIn) { B.innerHTML = `<div class="cs-panel2"><h3>Friends</h3><div class="bd">Friends, trading and sending coins need an account. <button class="cs-btn sm" id="fGo">Sign in</button></div></div>`; $('#fGo', B).onclick = () => { this.tab = 'profile'; this.render(); }; return; }
    B.innerHTML = '<div class="cs-mut">Loading friends…</div>';
    let list = [], trades = [];
    try { [list, trades] = await Promise.all([P.friends(), P.trades()]); } catch (e) { B.innerHTML = `<div class="cs-mut">${esc(e.message)}</div>`; return; }
    const tile = (it) => itemCard({ ...it, uid: 'x' + it.uid });
    B.innerHTML = `<div class="cs-cols" style="display:grid;grid-template-columns:minmax(280px,380px) 1fr;gap:20px">
      <div><div class="cs-panel2"><h3>Add a friend</h3><div class="bd"><div class="cs-row"><input id="fAdd" placeholder="Username (or Name#1234)" style="flex:1"><button class="cs-btn" id="fAddGo">Add</button></div>
        <div class="cs-small cs-mut" style="margin-top:6px">You are <b style="color:#fff">${P.username ? '@' + esc(P.username) : esc(P.d.name || 'Player') + '#' + esc(P.tag || '')}</b>${P.username ? '' : ' · pick a username in Profile so friends can find you'}</div></div></div>
        <div class="cs-panel2"><h3>Friends (${list.filter((f) => f.state === 'accepted').length})</h3><div class="bd" id="fList">${list.map((f) => `<div class="cs-row" style="margin-bottom:8px"><div style="flex:1;min-width:0"><b>${esc(f.name)}</b><span class="cs-mut">${f.username ? ' @' + esc(f.username) : '#' + esc(f.tag)}</span><div class="cs-small cs-mut">${f.state === 'accepted' ? 'friend' : f.incoming ? 'wants to be friends' : 'request sent'}</div></div>
          ${f.state === 'accepted' ? `<button class="cs-btn sm" data-trade="${esc(f.id)}">Trade</button><button class="cs-btn alt sm" data-gift="${esc(f.id)}">Send coins</button>` : f.incoming ? `<button class="cs-btn sm" data-acc="${esc(f.id)}">Accept</button>` : ''}<button class="cs-btn alt sm" data-rm="${esc(f.id)}">✕</button></div>`).join('') || '<span class="cs-mut cs-small">No friends yet.</span>'}</div></div></div>
      <div><div class="cs-panel2"><h3>Open trades</h3><div class="bd">${trades.map((t) => `<div style="border-bottom:1px solid #2e343d;padding-bottom:10px;margin-bottom:10px"><div class="cs-row"><b>${t.mine ? 'You → ' + esc(t.to_name) : esc(t.from_name) + ' → you'}</b><span style="flex:1"></span>
          ${t.mine ? `<button class="cs-btn alt sm" data-tr="${t.id}" data-ok="0">Cancel</button>` : `<button class="cs-btn sm" data-tr="${t.id}" data-ok="1">Accept</button><button class="cs-btn alt sm" data-tr="${t.id}" data-ok="0">Decline</button>`}</div>
          <div class="cs-small cs-mut" style="margin:6px 0">${t.mine ? 'You give' : 'They give'}: ${t.give_coins ? '🪙 ' + t.give_coins : ''}</div><div class="cs-tiles">${t.give.map(tile).join('')}</div>
          <div class="cs-small cs-mut" style="margin:6px 0">${t.mine ? 'You get' : 'You give'}: ${t.want_coins ? '🪙 ' + t.want_coins : ''}</div><div class="cs-tiles">${t.want.map(tile).join('')}</div></div>`).join('') || '<span class="cs-mut cs-small">No open trades.</span>'}</div></div></div></div>`;
    paintAll(B, trades.flatMap((t) => [...t.give, ...t.want]).map((it) => ({ ...it, uid: 'x' + it.uid })));
    const act = async (fn, ok) => { try { const r = await fn(); this.h.toast(typeof r === 'string' ? r : ok); } catch (e) { this.h.toast(e.message); } this.render(); };
    $('#fAddGo', B).onclick = () => act(() => P.addFriend($('#fAdd', B).value.trim()), 'Request sent');
    B.querySelectorAll('[data-acc]').forEach((b) => (b.onclick = () => act(() => P.acceptFriend(b.dataset.acc), 'Friends!')));
    B.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => { if (confirm('Remove this friend?')) act(() => P.removeFriend(b.dataset.rm), 'Removed'); }));
    B.querySelectorAll('[data-gift]').forEach((b) => (b.onclick = () => { const n = +prompt('How many coins to send?', '100'); if (n > 0) act(() => P.giftCoins(b.dataset.gift, n), 'Sent'); }));
    B.querySelectorAll('[data-tr]').forEach((b) => (b.onclick = () => act(() => P.respondTrade(+b.dataset.tr, b.dataset.ok === '1'), 'Done')));
    B.querySelectorAll('[data-trade]').forEach((b) => (b.onclick = () => this.tradeWindow(list.find((f) => f.id === b.dataset.trade))));
  }
  async tradeWindow(friend) {
    const P = this.P; let theirs = [];
    try { theirs = await P.friendItems(friend.id); } catch (e) { this.h.toast(e.message); return; }
    const mine = P.d.inventory.filter((i) => !i.listed && ITEM_BY_ID[i.def] && ITEM_BY_ID[i.def].kind !== 'emote' || (!i.listed && ITEM_BY_ID[i.def]));
    const give = new Set(), want = new Set();
    const m = document.createElement('div'); m.className = 'cs cs-modal';
    const draw = () => {
      m.innerHTML = `<div class="cs-card" style="width:min(1100px,96vw);padding:0"><div class="cs-row" style="padding:14px 18px;border-bottom:1px solid #2e343d"><b style="font-size:17px">Trade with ${esc(friend.name)}#${esc(friend.tag)}</b><span style="flex:1"></span><button class="cs-btn alt sm" data-x>✕</button></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;padding:16px"><div><div class="cs-sec" style="margin-top:0">You give (${give.size}) · coins <input id="gc" type="number" min="0" value="${m.gc || 0}" style="width:110px"></div><div class="cs-tiles" style="max-height:52vh;overflow:auto">${mine.map((i) => itemCard(i, '', give.has(i.uid) ? 'GIVING' : '')).join('')}</div></div>
          <div><div class="cs-sec" style="margin-top:0">You get (${want.size}) · coins <input id="wc" type="number" min="0" value="${m.wc || 0}" style="width:110px"></div><div class="cs-tiles" style="max-height:52vh;overflow:auto">${theirs.map((i) => itemCard({ ...i, uid: 't' + i.uid }, '', want.has(i.uid) ? 'WANT' : '')).join('') || '<span class="cs-mut cs-small">They have no tradable items.</span>'}</div></div></div>
        <div class="cs-row" style="padding:0 16px 16px"><span class="cs-mut cs-small">Both sides are checked again on the server when they accept.</span><span style="flex:1"></span><button class="cs-go" data-send style="padding:10px 26px;font-size:15px">SEND OFFER</button></div></div>`;
      paintAll(m, [...mine, ...theirs.map((i) => ({ ...i, uid: 't' + i.uid }))]);
      $('[data-x]', m).onclick = () => m.remove();
      $('#gc', m).oninput = (e) => (m.gc = +e.target.value); $('#wc', m).oninput = (e) => (m.wc = +e.target.value);
      m.querySelectorAll('[data-uid]').forEach((t) => (t.onclick = () => { const u = t.dataset.uid; if (u.startsWith('t')) { const r = u.slice(1); want.has(r) ? want.delete(r) : want.add(r); } else give.has(u) ? give.delete(u) : give.add(u); draw(); }));
      $('[data-send]', m).onclick = async () => { try { await P.offerTrade(friend.id, [...give], m.gc || 0, [...want], m.wc || 0); this.h.toast('Offer sent'); m.remove(); this.render(); } catch (e) { this.h.toast(e.message); } };
    };
    document.body.appendChild(m); draw();
  }
  // ---- ADMIN (only accounts the owner put in cs_admins; the server re-checks every call) ----
  async tab_admin(B) {
    const P = this.P; if (!P.admin) { B.innerHTML = ''; return; }
    const defs = Object.values(ITEM_BY_ID).filter((d) => d.kind !== 'emote' || true).sort((a, b) => b.tier - a.tier);
    const nc = P.nftcfg || { rpc: '', trees: [], canopy: 0, on: false };
    setTimeout(() => { const x = document.createElement('div'); x.className = 'cs-panel2'; x.style.marginTop = '14px';
      x.innerHTML = `<h3>NFT minting</h3><div class="bd"><div class="cs-small cs-mut">Compressed NFTs on Solana. The minter runs on STUMF (switched off there too until you fund it). RPC: a DAS-capable URL (a free Helius key works). Trees: the Merkle tree address(es) the minter created.</div>
        <div class="cs-row" style="margin-top:8px"><input id="nRpc" placeholder="RPC URL" style="flex:1" value="${esc(nc.rpc)}"></div>
        <div class="cs-row" style="margin-top:6px"><input id="nTrees" placeholder="Tree addresses, comma separated" style="flex:1" value="${esc((nc.trees || []).join(','))}"><input id="nCan" type="number" min="0" max="17" style="width:90px" value="${nc.canopy | 0}" title="canopy depth"></div>
        <div class="cs-row" style="margin-top:6px"><label class="cs-small"><input type="checkbox" id="nOn" ${nc.on ? 'checked' : ''}> Minting open to players</label><span style="flex:1"></span><button class="cs-btn sm" id="nSave">Save</button></div></div>`;
      B.appendChild(x);
      $('#nSave', x).onclick = async () => { try { await P.adminNftCfg({ rpc: $('#nRpc', x).value.trim(), trees: $('#nTrees', x).value.split(',').map((t) => t.trim()).filter(Boolean), canopy: +$('#nCan', x).value || 0, on: $('#nOn', x).checked }); await P.sync(); this.h.toast('Saved'); } catch (e) { this.h.toast(e.message); } };
    }, 0);
    B.innerHTML = `<div class="cs-panel2"><h3>Admin · give coins and items</h3><div class="bd">
      <div class="cs-row"><input id="aQ" placeholder="Search players by name" style="flex:1"><button class="cs-btn" id="aFind">Search</button></div><div id="aRes" style="margin-top:10px"></div>
      <div class="cs-row" style="margin-top:12px"><input id="aCoins" type="number" placeholder="Coins (+/-)" style="width:160px"><select id="aDef" style="flex:1"><option value="">(no item)</option>${defs.map((d) => `<option value="${esc(d.id)}">[${esc(RARITY[d.tier].name)}] ${esc(itemInfo({ def: d.id, float: 0, seed: 0 }).label)}</option>`).join('')}</select><input id="aN" type="number" value="1" min="1" max="100" style="width:80px"></div>
      <div class="cs-small cs-mut" style="margin-top:6px">Pick a player above, then Give. Every grant is logged on the server.</div>
      <div class="cs-row" style="margin-top:14px"><button class="cs-btn alt" id="aAll">Reset my inventory to one of everything</button></div></div></div>`;
    $('#aAll', B).onclick = async () => { if (!confirm('Delete everything in YOUR inventory and replace it with one of every item?')) return; try { const n = await P.adminCollection(); this.h.toast(`Inventory reset: ${n} items`); } catch (e) { this.h.toast(e.message); } };
    let target = null;
    $('#aFind', B).onclick = async () => {
      try { const list = await P.adminFind($('#aQ', B).value.trim()); const R = $('#aRes', B); R.innerHTML = '';
        for (const u of list) { const r = document.createElement('div'); r.className = 'cs-row'; r.style.margin = '4px 0'; r.innerHTML = '<span class="n" style="flex:1"></span><span class="cs-coin c"></span><button class="cs-btn sm">Give</button>';
          $('.n', r).textContent = `${u.name}#${u.tag} · level ${Math.floor(Math.sqrt(u.xp / 100)) + 1}`; $('.c', r).textContent = '🪙 ' + Number(u.coins).toLocaleString();
          $('button', r).onclick = async () => { target = u; try { const g = await P.adminGrant(u.id, +$('#aCoins', B).value || 0, $('#aDef', B).value, +$('#aN', B).value || 1); this.h.toast(`${u.name} now has 🪙 ${Number(g.coins).toLocaleString()}`); if (u.id === (P.sess && P.sess.user && P.sess.user.id)) P.sync(); $('#aFind', B).click(); } catch (e) { this.h.toast(e.message); } };
          R.appendChild(r); } } catch (e) { this.h.toast(e.message); }
    };
    $('#aFind', B).click();
  }
  // ---- QUESTS ----
  // ---- COMMUNITY: login streak, achievements, leaderboards, the weekly tournament, clans ----
  tab_community(B) {
    const P = this.P, got = ((P.d.ach || {}).got) || [], streak = P.d.streak || 0, signed = P.signedIn;
    const list = (rows, unit) => rows && rows.length ? rows.map((r, i) => `<div class="cs-row" style="padding:4px 0;border-bottom:1px solid #222a33"><b style="width:28px">${i + 1}</b><span style="flex:1">${r.clan ? `<span class="cs-mut">[${esc(r.clan)}]</span> ` : ''}${esc(r.name)}</span><b>${r.v ?? r.pts ?? r.xp}</b><span class="cs-mut cs-small" style="margin-left:4px">${unit}</span></div>`).join('') : '<span class="cs-mut cs-small">Nobody yet.</span>';
    B.innerHTML = `<div class="cs-h">Login streak</div>
      <div class="cs-row" style="gap:6px;flex-wrap:wrap;margin-bottom:6px">${LOGIN_PAY.map((n, i) => `<div class="cs-card" style="text-align:center;min-width:64px;${i < streak ? 'border-color:#f2a33a' : ''}"><div class="cs-small cs-mut">Day ${i + 1}</div><b>${n}</b></div>`).join('')}</div>
      <div class="cs-small cs-mut" style="margin-bottom:14px">Play on consecutive days: day ${streak || 0} of 7. Miss a day and it starts again.</div>
      <div class="cs-h">Achievements · ${got.length}/${ACHIEVEMENTS.length}</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:8px;margin-bottom:14px">${ACHIEVEMENTS.map((a) => { const has = got.includes(a.id), secret = a.hidden && !has; return `<div class="cs-card" style="${has ? 'border-color:#5fbf5f' : 'opacity:.75'}"><b>${has ? '🏅' : '🔒'} ${esc(secret ? '???' : a.name)}</b><div class="cs-small cs-mut">${esc(secret ? 'Hidden until you find it' : a.desc)}${a.pay ? ' · ' + a.pay + ' coins' : ''}</div></div>`; }).join('')}</div>
      ${signed ? `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px">
        <div><div class="cs-h">Weekly tournament</div><div id="cTour" class="cs-small cs-mut">Loading…</div></div>
        <div><div class="cs-h">Leaderboards</div><div class="cs-seg" id="cLbK">${[['rank', 'Rank'], ['xp', 'Level'], ['tour', 'This week']].map(([k, n], i) => `<button data-lb="${k}" class="${i ? '' : 'on'}">${n}</button>`).join('')}</div><div id="cLb" class="cs-small">Loading…</div></div>
        <div><div class="cs-h">Clan</div><div id="cClan" class="cs-small cs-mut">Loading…</div><div class="cs-h" style="margin-top:12px">Top clans</div><div id="cClans" class="cs-small">Loading…</div></div></div>`
      : '<div class="cs-card cs-small">Sign in (Profile) for leaderboards, clans and the weekly tournament: they need an account so results can be checked.</div>'}`;
    if (!signed) return;
    const lb = (k) => P.leaderboard(k).then((rows) => { const el = $('#cLb', B); if (el) el.innerHTML = list(rows, k === 'rank' ? 'RR' : k === 'xp' ? 'XP' : 'pts'); }).catch(() => { const el = $('#cLb', B); if (el) el.textContent = 'Leaderboards need the latest database update (supabase.sql).'; });
    lb('rank'); B.querySelectorAll('[data-lb]').forEach((b) => (b.onclick = () => { B.querySelectorAll('[data-lb]').forEach((x) => x.classList.toggle('on', x === b)); lb(b.dataset.lb); }));
    P.tournament().then((t) => { const el = $('#cTour', B); if (!el || !t) return;
      const mine = (t.last || []).find((x) => x.me && !x.claimed);
      el.innerHTML = `<div>Ends ${new Date(t.ends).toLocaleString()} · your points: <b>${t.mine || 0}</b> (win 3, draw 1, +1 per 5 kills; matches with other players)</div>
        <div style="margin-top:6px">${list((t.top || []).map((x) => ({ name: x.name, v: x.pts })), 'pts')}</div>
        <div class="cs-mut" style="margin-top:6px">Last week: ${(t.last || []).map((x, i) => `${['🥇', '🥈', '🥉'][i]} ${esc(x.name)} (${x.pts})`).join(' · ') || 'no results'} · prizes 2000 / 1000 / 500 coins</div>
        ${mine ? '<button class="cs-btn sm" id="cClaim" style="margin-top:6px">Claim your prize</button>' : ''}`;
      const c = $('#cClaim', B); if (c) c.onclick = async () => { try { const r = await P.tourClaim(); this.h.toast(`+${r.granted} coins (place ${r.place})`); this.render(); } catch (e) { this.h.toast(e.message || 'Could not claim'); } };
    }).catch(() => { const el = $('#cTour', B); if (el) el.textContent = 'The tournament needs the latest database update (supabase.sql).'; });
    const clan = () => P.clanInfo().then((c) => { const el = $('#cClan', B); if (!el) return;
      if (c && c.tag) { el.innerHTML = `<b>[${esc(c.tag)}] ${esc(c.name)}</b> · ${c.members.length} member(s)<div style="margin-top:6px">${list(c.members.map((m) => ({ name: m.name, v: m.xp })), 'XP')}</div><button class="cs-btn sm" id="cLeave" style="margin-top:6px">${c.owner ? 'Disband clan' : 'Leave clan'}</button>`;
        $('#cLeave', B).onclick = async () => { if (!confirm(c.owner ? 'Disband the clan for everyone?' : 'Leave the clan?')) return; await P.clanLeave(); this.render(); }; }
      else { el.innerHTML = `<div class="cs-row" style="gap:6px;flex-wrap:wrap"><input id="cTag" maxlength="5" placeholder="TAG" style="width:80px;text-transform:uppercase"><input id="cName" maxlength="30" placeholder="Clan name (to create)" style="flex:1;min-width:120px"></div>
          <div class="cs-row" style="gap:6px;margin-top:6px"><button class="cs-btn sm" id="cJoin">Join by tag</button><button class="cs-btn sm" id="cMake">Create (1000 coins)</button></div>`;
        const go = (fn) => async () => { try { await fn(); this.render(); } catch (e) { this.h.toast(e.message || 'Failed'); } };
        $('#cJoin', B).onclick = go(() => P.clanJoin($('#cTag', B).value)); $('#cMake', B).onclick = go(() => P.clanCreate($('#cTag', B).value, $('#cName', B).value)); }
    }).catch(() => { const el = $('#cClan', B); if (el) el.textContent = 'Clans need the latest database update (supabase.sql).'; });
    clan();
    P.clanTop().then((rows) => { const el = $('#cClans', B); if (el) el.innerHTML = list((rows || []).map((r) => ({ name: `[${r.tag}] ${r.name} (${r.members})`, v: r.xp })), 'XP'); }).catch(() => {});
  }
  tab_quests(B) {
    const P = this.P; P.ensureQuests();
    const row = (q) => `<div class="cs-card" style="margin-bottom:8px"><div class="cs-row"><b>${esc(q.text)}</b><span class="cs-mut cs-small">${q.weekly ? 'weekly' : 'daily'}</span><span style="flex:1"></span><span class="cs-coin">🪙 ${q.coins}</span>
      ${q.claimed ? '<span class="cs-mut">claimed</span>' : `<button class="cs-btn sm" data-claim="${esc(q.id)}" ${q.prog >= q.goal ? '' : 'disabled'}>CLAIM</button>`}</div>
      <div class="cs-bar" style="margin-top:8px"><i style="width:${Math.round(q.prog / q.goal * 100)}%"></i></div><div class="cs-small cs-mut" style="margin-top:4px">${q.prog} / ${q.goal}</div></div>`;
    B.innerHTML = `<div class="cs-h">Daily</div>${P.d.quests.filter((q) => !q.weekly).map(row).join('')}<div class="cs-h">Weekly</div>${P.d.quests.filter((q) => q.weekly).map(row).join('')}
      <div class="cs-mut cs-small">New daily quests every day (UTC). Matches against bots count, at half the coins.</div>`;
    B.querySelectorAll('[data-claim]').forEach((b) => (b.onclick = async () => { const n = await P.claimQuest(b.dataset.claim); this.h.toast(n ? `+${n} coins` : 'Daily coin limit reached'); this.render(); }));
  }
  // ---- GUNSMITH: gun levels and attachments ----
  tab_guns(B) {
    const P = this.P, list = WEAPONS.filter((w) => slotsFor(w.id).length);
    const sel = W_BY_ID[this.gunSel] && slotsFor(this.gunSel).length ? this.gunSel : 'ak47';
    const lvlOf = (wid) => gunLevel(P.gun(wid).xp);
    const bar = (wid) => { const xp = P.gun(wid).xp, l = gunLevel(xp); if (l >= GUN_MAX) return 100; const a = xpForLevel(l), b = xpForLevel(l + 1); return Math.round((xp - a) / (b - a) * 100); };
    const cats = [['rifle', 'Rifles'], ['sniper', 'Snipers'], ['smg', 'SMGs'], ['heavy', 'Heavy'], ['pistol', 'Pistols']];
    const g = P.gun(sel), L = lvlOf(sel), slotName = { optic: 'Optic', muzzle: 'Muzzle', reticle: 'Scope reticle' };
    B.innerHTML = `<div class="cs-cols" style="display:grid;grid-template-columns:minmax(220px,300px) 1fr;gap:14px">
      <div class="cs-panel2" style="max-height:70vh;overflow:auto"><div class="bd">${cats.map(([c, n]) => `<div class="cs-h" style="margin-top:6px">${n}</div>` + list.filter((w) => w.cat === c).map((w) => `
        <div class="cs-card" data-gun="${w.id}" style="margin-bottom:6px;cursor:pointer;${w.id === sel ? 'outline:2px solid var(--acc,#e8a33a)' : ''}"><div class="cs-row"><img src="${weaponIcon(w.id)}" style="height:18px;opacity:.9"><b class="cs-small">${esc(w.name)}</b><span style="flex:1"></span><span class="cs-small">${lvlOf(w.id) >= GUN_MAX ? '★ ' : ''}Lv ${lvlOf(w.id)}</span></div>
        <div class="cs-bar" style="margin-top:6px"><i style="width:${bar(w.id)}%"></i></div></div>`).join('')).join('')}</div></div>
      <div class="cs-panel2"><div class="bd">
        <div class="cs-row"><img src="${weaponIcon(sel)}" style="height:42px"><div><h2 style="margin:0">${esc(W_BY_ID[sel].name)}</h2>
        <div class="cs-mut">Level ${L}${L >= GUN_MAX ? ' · <b style="color:#ffd23a">★ PRESTIGE</b>' : ` · ${g.xp} / ${xpForLevel(L + 1)} XP to level ${L + 1}`}</div></div></div>
        ${slotsFor(sel).map((slot) => `<div class="cs-h" style="margin-top:14px">${slotName[slot]}</div><div class="cs-row" style="flex-wrap:wrap;gap:8px">${optionsFor(sel, slot).map((o) => {
          const locked = L < o.lvl, on = g.att[slot] === o.id;
          return `<button class="cs-btn ${on ? '' : 'alt'} sm" data-att="${slot}:${o.id}" ${locked ? 'disabled' : ''} title="${locked ? 'Unlocks at level ' + o.lvl : ''}">${esc(o.name)}${locked ? ` <span class="cs-mut">· Lv ${o.lvl}</span>` : ''}</button>`;
        }).join('')}</div>`).join('')}
        <div class="cs-small cs-mut" style="margin-top:16px;line-height:1.5">Level a gun by playing with it: every point of damage, every kill (headshots more) and every round won while holding it.
          Attachments never change how a gun performs: an optic lets you <b>hold right click to aim down sights</b> (bullets go where the dot is; recoil moves your view, so pull down), muzzles are looks only,
          and the <b>Level 10 suppressor</b> only makes the gun quieter. Snipers choose their scope's reticle.</div>
      </div></div></div>`;
    B.querySelectorAll('[data-gun]').forEach((e) => (e.onclick = () => { this.gunSel = e.dataset.gun; this.h.sound('tick'); this.render(); }));
    B.querySelectorAll('[data-att]').forEach((e) => (e.onclick = async () => { const [slot, id] = e.dataset.att.split(':'); try { await P.gunEquip(sel, slot, id); this.h.sound('buy'); } catch (err) { this.h.toast(err.message); } this.render(); }));
  }
  // ---- PROFILE ----
  // ---- the player's Solana wallet (for item NFTs): created here, PIN-locked, export to Phantom / Jupiter ----
  async walletPanel(W) {
    const P = this.P, cfg = P.nftcfg || {}, short = (a) => a.slice(0, 4) + '…' + a.slice(-4);
    const head = '<div class="cs-row"><b style="font-size:16px">◎ Wallet</b><span class="cs-chip">Solana · for your item NFTs</span></div>';
    if (!P.signedIn) { W.innerHTML = head + '<div class="cs-mut cs-small" style="margin-top:6px">Sign in to get your own wallet for item NFTs.</div>'; return; }
    if (!(await WAL.walletSupported())) { W.innerHTML = head + '<div class="cs-mut cs-small" style="margin-top:6px">This browser can\'t create a Solana wallet (it needs Ed25519). Update it, or use Chrome / Safari / Firefox.</div>'; return; }
    const pinOk = (p) => /^\d{6,12}$/.test(p);
    if (!P.wallet) {
      W.innerHTML = head + `<div class="cs-mut cs-small" style="margin:6px 0">Your wallet is made on this device and locked with a PIN only you know. Only the locked copy is saved to your account (so it works on your other devices); without the PIN nobody can use it, including us. <b>Forget the PIN and the wallet is gone</b>, so export a backup.</div>
        <div class="cs-row"><input id="wP1" type="password" inputmode="numeric" placeholder="PIN (6-12 digits)" style="width:170px"><input id="wP2" type="password" inputmode="numeric" placeholder="PIN again" style="width:150px"><button class="cs-btn" id="wNew">Create wallet</button></div>`;
      $('#wNew', W).onclick = async () => {
        const p1 = $('#wP1', W).value, p2 = $('#wP2', W).value;
        if (!pinOk(p1)) return this.h.toast('PIN: 6 to 12 digits'); if (p1 !== p2) return this.h.toast('The PINs don\'t match');
        try { const kp = await WAL.newKeypair(); await P.saveWallet(await WAL.lock(kp, p1)); this.kp = kp; this.h.toast('Wallet created'); } catch (e) { this.h.toast(e.message); }
        this.walletPanel(W);
      };
      return;
    }
    const addr = P.wallet.address, kp = this.kp && this.kp.address === addr ? this.kp : null, net = cfg.rpc ? WAL.rpc(cfg.rpc) : null;
    W.innerHTML = head + `<div class="cs-row" style="margin-top:8px"><code style="font-size:12px;word-break:break-all">${esc(addr)}</code><button class="cs-btn alt sm" id="wCopy">Copy address</button><span class="cs-small cs-mut" id="wBal"></span></div>
      ${kp ? `<div class="cs-row" style="margin-top:8px"><button class="cs-btn alt sm" id="wExp">Export key</button><button class="cs-btn alt sm" id="wLock">Lock</button></div>
        <div id="wNft" style="margin-top:10px" class="cs-small cs-mut">${net ? 'Loading your NFTs…' : 'NFTs show here once the game\'s NFT network is set up.'}</div>`
      : `<div class="cs-row" style="margin-top:8px"><input id="wPin" type="password" inputmode="numeric" placeholder="PIN" style="width:150px"><button class="cs-btn" id="wOpen">Unlock</button></div>`}`;
    $('#wCopy', W).onclick = () => { copyText(addr) ? this.h.toast('Address copied') : prompt('Your address', addr); };
    if (net) net.balance(addr).then((b) => { const el = $('#wBal', W); if (el) el.textContent = b.toFixed(4) + ' SOL'; }).catch(() => {});
    if (!kp) { $('#wOpen', W).onclick = async () => { try { this.kp = await WAL.unlock(P.wallet.box, $('#wPin', W).value); } catch (e) { return this.h.toast(e.message); } this.walletPanel(W); }; return; }
    $('#wLock', W).onclick = () => { this.kp = null; this.walletPanel(W); };
    $('#wExp', W).onclick = async () => {
      const pin = prompt('Export your private key\n\nAnyone with this key owns everything in the wallet. Never share it or paste it into a website. In Phantom or Jupiter: Add / Import wallet > Import private key.\n\nEnter your PIN to show it:'); if (!pin) return;
      let k; try { k = await WAL.unlock(P.wallet.box, pin); } catch (e) { return this.h.toast(e.message); }
      const m = document.createElement('div'); m.className = 'cs cs-modal';
      m.innerHTML = `<div class="cs-card"><b>Private key (Phantom / Jupiter / Solflare format)</b><div class="cs-small" style="color:#ff8a7a;margin:6px 0">Keep it secret. Anyone with it controls this wallet.</div>
        <textarea readonly style="width:100%;height:84px;font:12px monospace">${esc(WAL.exportKey(k))}</textarea><div class="cs-row" style="margin-top:8px"><button class="cs-btn sm" data-c>Copy</button><button class="cs-btn alt sm" data-x>Done</button></div></div>`;
      document.body.appendChild(m);
      $('[data-c]', m).onclick = () => { const t = $('textarea', m); t.select(); if (document.execCommand('copy')) this.h.toast('Copied: paste it straight into your wallet app'); };
      $('[data-x]', m).onclick = () => m.remove();
    };
    if (!net) return;
    let list = []; try { list = (await net.nfts(addr)).filter((a) => !cfg.trees || !cfg.trees.length || cfg.trees.includes(a.compression && a.compression.tree)); } catch (e) { $('#wNft', W).textContent = 'Could not load NFTs: ' + e.message; return; }
    const N = $('#wNft', W); if (!N) return;
    N.className = '';
    N.innerHTML = `<div class="cs-row"><b>${list.length} NFT${list.length === 1 ? '' : 's'}</b><span style="flex:1"></span>${list.length ? '<input id="wTo" placeholder="Send to address (Phantom, Jupiter…)" style="width:280px"><button class="cs-btn alt sm" id="wAll">Send all</button>' : ''}</div>
      ${list.map((a) => `<div class="cs-row" style="margin-top:6px"><span style="flex:1">${esc((a.content && a.content.metadata && a.content.metadata.name) || a.id)}</span><button class="cs-btn sm" data-send="${esc(a.id)}">Send</button></div>`).join('') || '<div class="cs-mut cs-small">None yet. Mint an item from its window in your inventory.</div>'}`;
    const send = async (ids) => {
      const to = ($('#wTo', W).value || '').trim(); if (!to) return this.h.toast('Paste the address to send to');
      if (!confirm(`Send ${ids.length} NFT${ids.length === 1 ? '' : 's'} to ${short(to)}? This can't be undone.`)) return;
      let ok = 0; for (const id of ids) { try { await net.sendNft(this.kp, id, to, cfg.canopy || 0); ok++; } catch (e) { this.h.toast(e.message); break; } }
      this.h.toast(`Sent ${ok} of ${ids.length}`); setTimeout(() => this.walletPanel(W), 4000);
    };
    N.querySelectorAll('[data-send]').forEach((b) => (b.onclick = () => send([b.dataset.send])));
    const all = $('#wAll', W); if (all) all.onclick = () => send(list.map((a) => a.id));
  }
  tab_profile(B) {
    const P = this.P, s = P.d.stats;
    B.innerHTML = `<div class="cs-card" style="margin-bottom:12px" id="pfAcct"></div><div class="cs-card"><div class="cs-row"><b style="font-size:20px" id="pfN"></b><span class="cs-chip cs-lvl">Level ${P.level}</span></div>
      <div class="cs-row" style="margin-top:10px"><input id="pfName" maxlength="20" placeholder="Your name"><button class="cs-btn alt sm" id="pfSave">Save name</button></div>
      <div class="cs-row" style="margin-top:8px"><input id="pfUser" maxlength="16" placeholder="Username (friends add you by this)"><button class="cs-btn alt sm" id="pfUserSave">Save username</button></div>
      <div class="cs-grid" style="margin-top:12px">${[['Matches', s.matches], ['Wins', s.wins], ['Kills', s.k], ['Deaths', s.d], ['K/D', (s.k / Math.max(1, s.d)).toFixed(2)], ['Headshot %', Math.round(s.hs / Math.max(1, s.k) * 100) + '%'], ['MVPs', s.mvp]]
        .map(([n, v]) => `<div class="cs-card"><div class="cs-mut cs-small">${n}</div><b style="font-size:20px">${v}</b></div>`).join('')}</div></div>`;
    const wl = document.createElement('div'); wl.className = 'cs-card'; wl.style.marginTop = '12px'; B.appendChild(wl); this.walletPanel(wl);
    $('#pfN', B).textContent = P.d.name || 'Player'; $('#pfName', B).value = P.d.name || ''; $('#pfUser', B).value = P.username || '';
    $('#pfUserSave', B).onclick = async () => { try { const u = await P.setUsername($('#pfUser', B).value); this.h.toast('Username saved: @' + u); } catch (e) { this.h.toast(e.message); } this.render(); };
    $('#pfSave', B).onclick = async () => { try { const n = await P.setName($('#pfName', B).value); this.h.toast('Name saved: ' + n + (P.tag ? '#' + P.tag : '')); } catch (e) { this.h.toast(e.message); } this.render(); };
    const A = $('#pfAcct', B);
    if (!P.cloud) { A.innerHTML = '<b>Local profile</b><div class="cs-mut cs-small">Your coins and items are saved in this browser. (The game owner can switch on free accounts to sync across devices and trade.)</div>'; return; }
    if (P.signedIn) { A.innerHTML = `<b>Signed in</b> <span class="cs-mut cs-small">${P.online ? 'synced' : esc(P.err || 'offline')}</span><div class="cs-row" style="margin-top:8px"><button class="cs-btn alt sm" id="aSync">Sync now</button><button class="cs-btn alt sm" id="aOut">Sign out</button></div>`;
      $('#aSync', A).onclick = async () => { await P.sync(); this.render(); }; $('#aOut', A).onclick = () => { P.signOut(); this.render(); }; return; }
    A.innerHTML = `<b>Account</b><div class="cs-mut cs-small">Sync coins and items across devices, trade on the market.</div>
      <div class="cs-row cs-acctf" style="margin-top:8px"><input id="aN" maxlength="20" placeholder="player name" value="${esc(P.d.name || '')}" autocomplete="nickname"><input id="aE" type="email" inputmode="email" autocapitalize="off" placeholder="email" autocomplete="email"><input id="aP" type="password" placeholder="password (8+)" autocomplete="current-password"></div>
      <div class="cs-row" style="margin-top:8px"><button class="cs-btn sm" id="aIn">Sign in</button><button class="cs-btn alt sm" id="aUp">Create account</button></div><div class="cs-small cs-mut" id="aMsg" style="margin-top:6px"></div>`;
    const go = async (up) => { const e = $('#aE', A).value.trim(), p = $('#aP', A).value; const msg = $('#aMsg', A);
      try { if (up) { const nm = ($('#aN', A).value || '').replace(/[<>#]/g, '').trim().slice(0, 20); if (nm.length >= 2) { P.d.name = nm; P.changed(); } const r = await P.signUp(e, p, P.d.name); msg.textContent = r.access_token ? 'Account created.' : 'STUMF just emailed you a confirmation link. Open it and you\'re signed in.'; if (r.access_token) await P.sync(); } else await P.signIn(e, p); this.render(); } catch (err) { msg.textContent = err.message; } };
    $('#aIn', A).onclick = () => go(false); $('#aUp', A).onclick = () => go(true);
  }
  // ---- SETTINGS ----
  tab_settings(B) {
    const S = this.h.settings();
    const sl = (k, n, min, max, step) => `<label class="cs-card"><div class="cs-small cs-mut">${n}: <b id="v_${k}">${S[k]}</b></div><input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${S[k]}" style="width:100%"></label>`;
    B.innerHTML = `<div class="cs-h">Mouse & view</div><div class="cs-grid">${sl('sens', 'Sensitivity', 0.2, 6, 0.05)}${sl('fov', 'Field of view', 70, 110, 1)}${sl('touchSens', 'Touch look speed (phones)', 0.3, 3, 0.05)}${sl('vol', 'Volume', 0, 1, 0.05)}${sl('bright', 'Brightness (exposure)', 0.6, 1.6, 0.02)}</div>
      <div class="cs-h">Crosshair</div><div class="cs-grid">${sl('xSize', 'Size', 1, 20, 1)}${sl('xGap', 'Gap', -4, 12, 1)}${sl('xThick', 'Thickness', 1, 6, 1)}${sl('xOutline', 'Outline', 0, 1, 0.1)}
        <label class="cs-card"><div class="cs-small cs-mut">Colour</div><input type="color" data-k="xColor" value="${S.xColor}" style="width:100%;height:34px"></label>
        <label class="cs-card"><div class="cs-small cs-mut">Style</div><select data-k="xDyn"><option value="0">Static</option><option value="1">Dynamic</option></select></label>
        <label class="cs-card"><div class="cs-small cs-mut">Centre dot</div><select data-k="xDot"><option value="0">Off</option><option value="1">On</option></select></label>
        <label class="cs-card"><div class="cs-small cs-mut">Shape</div><select data-k="xStyle"><option value="classic">Classic +</option><option value="t">T (no top)</option><option value="circle">Circle</option><option value="dot">Dot only</option></select></label>
        <div class="cs-card"><div class="cs-small cs-mut">Share code</div><div class="cs-row" style="gap:4px"><input id="xCode" style="flex:1;min-width:0;font:11px monospace" value="${xhCode(S)}"><button class="cs-btn sm" id="xLoad">Load</button></div></div>
        <div class="cs-card" style="display:grid;place-items:center;min-height:90px;background:#3a4a3a"><div class="cs-xh" style="position:relative;left:auto;top:auto;width:1px;height:1px" id="xPrev"></div></div></div>
      <div class="cs-h">Spray (N in game)</div><div class="cs-row" style="gap:8px;flex-wrap:wrap;margin-bottom:10px">${SPRAYS.map((sp) => { const ok = this.P.level >= sp.lv; return `<button class="cs-card" data-spray="${sp.id}" ${ok ? '' : 'disabled'} style="width:96px;padding:6px;${(S.spray || 'gg') === sp.id ? 'border-color:#f2a33a' : ''};${ok ? '' : 'opacity:.45'}"><canvas width="80" height="80" data-sprayprev="${sp.id}"></canvas><div class="cs-small">${esc(sp.name)}</div><div class="cs-small cs-mut">${ok ? '' : 'level ' + sp.lv}</div></button>`; }).join('')}</div>
      <div class="cs-h">Music kit (plays when you're round MVP)</div><div class="cs-row" style="gap:8px;flex-wrap:wrap;margin-bottom:10px">${KITS.map((k) => { const ok = this.P.level >= k.lv; return `<div class="cs-card" style="min-width:150px;${(S.kit || 'default') === k.id ? 'border-color:#f2a33a' : ''};${ok ? '' : 'opacity:.45'}"><b>♫ ${esc(k.name)}</b><div class="cs-small cs-mut">${ok ? `${k.bpm} bpm` : 'level ' + k.lv}</div><div class="cs-row" style="gap:4px;margin-top:6px"><button class="cs-btn sm" data-kitplay="${k.id}">▶</button>${ok ? `<button class="cs-btn sm" data-kit="${k.id}">Use</button>` : ''}</div></div>`; }).join('')}</div>
      <div class="cs-h">Viewmodel</div><div class="cs-grid">${sl('vmX', 'Gun left / right', -0.08, 0.08, 0.005)}${sl('vmY', 'Gun up / down', -0.08, 0.06, 0.005)}${sl('vmZ', 'Gun near / far', -0.06, 0.08, 0.005)}${sl('vmFov', 'Viewmodel FOV', 50, 75, 1)}</div>
      <div class="cs-h">Graphics</div><div class="cs-grid"><label class="cs-card"><div class="cs-small cs-mut">Quality</div><select data-k="quality"><option value="0">Auto (picks the best profile this device holds steady)</option><option value="0.5">Compatibility (the lightest picture, for the oldest phones and computers)</option><option value="0.75">Performance (phones and older computers: steady 30-60 fps)</option><option value="1">Medium (steady 60 fps)</option><option value="1.5">High (mini PCs and laptops with built-in graphics: 60 fps)</option><option value="2">Ultra (gaming PCs with a graphics card: 60-120 fps)</option><option value="1.25">Xbox Optimized (Xbox Series X and S in Edge: built for a steady 60 fps)</option><option value="0.25">Battery Saver (30 fps, low resolution, no shadows or effects)</option></select></label>
        <label class="cs-card"><div class="cs-small cs-mut">Show FPS</div><select data-k="fps"><option value="0">Off</option><option value="1">On</option><option value="2">Detail (frame times, memory, load time)</option></select></label>
        <label class="cs-card"><div class="cs-small cs-mut">Crouch key (Ctrl+W can close the tab outside fullscreen)</div><select data-k="crouchKey"><option value="ctrl">Ctrl</option><option value="c">C (radio C off)</option></select></label>
        <label class="cs-card"><div class="cs-small cs-mut">Announcer voice</div><select data-k="voice"><option value="1">On</option><option value="0">Off</option></select></label>
        <label class="cs-card"><div class="cs-small cs-mut">Announcer</div><select data-k="voicePack">${Object.entries(VOICE_PACKS).map(([k, v]) => `<option value="${k}">${esc(v.name)}</option>`).join('')}</select> <button class="cs-btn alt sm" id="vTry" style="margin-top:6px">Hear it</button></label>
        <label class="cs-card"><div class="cs-small cs-mut">Gun hand</div><select data-k="hand"><option value="1">Right</option><option value="-1">Left</option></select></label>
        <label class="cs-card"><div class="cs-small cs-mut">Killcam (see how you died)</div><select data-k="killcam"><option value="1">On</option><option value="0">Off</option></select></label>
        <label class="cs-card"><div class="cs-small cs-mut">Instant replay: F9 saves the last 20-40 s as a video (uses more power)</div><select data-k="replay"><option value="0">Off</option><option value="1">On</option></select></label>${this.P.admin ? '<label class="cs-card"><div class="cs-small cs-mut">Recoil help (admin only · same as phones)</div><select data-k="recoilHelp"><option value="0">Off</option><option value="1">On</option></select></label>' : ''}</div>
      <div class="cs-h">Graphics details <span class="cs-small cs-mut" id="gfxNote"></span></div><div class="cs-grid">${GFX_UI.map(([k, n, o]) => (Array.isArray(o) ? `<label class="cs-card"><div class="cs-small cs-mut">${n}</div><select data-k="${k}">${o.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join('')}</select></label>` : sl(k, n, GFX_RANGES[k][0], GFX_RANGES[k][1], o))).join('')}
        <div class="cs-card"><button class="cs-btn alt sm" id="gfxReset">Back to the profile</button><div class="cs-small cs-mut" style="margin-top:6px">Change any one and the profile is shown as Custom. They apply from the next match.</div></div></div>
      <div class="cs-h">Controller & touch</div><div class="cs-grid">
        <label class="cs-card"><div class="cs-small cs-mut">TV safe margin (menus and HUD keep clear of the screen's edges; the 3D picture always fills it)</div><select data-k="tvSafe"><option value="-1">Auto (3% on a console or TV, none elsewhere)</option><option value="0">None</option><option value="2">2%</option><option value="3">3%</option><option value="4">4%</option><option value="5">5%</option><option value="6">6%</option><option value="8">8%</option></select></label>
        <label class="cs-card"><div class="cs-small cs-mut">TV text size (small print in menus and the HUD, for couch distance)</div><select data-k="tvText"><option value="-1">Auto (large on a console or TV)</option><option value="0">Off (desk sizes)</option><option value="1">Medium</option><option value="1.15">Large</option><option value="1.3">Largest</option></select></label>
        <label class="cs-card"><div class="cs-small cs-mut">Controller layout</div><select data-k="padLayout">${Object.entries(PAD_LAYOUTS).map(([k, v]) => `<option value="${k}">${esc(v.name)}</option>`).join('')}</select><div class="cs-small cs-mut" id="padHelp" style="margin-top:4px">${esc((PAD_LAYOUTS[S.padLayout] || PAD_LAYOUTS.default).help)}</div></label>
        <label class="cs-card"><div class="cs-small cs-mut">Controller look up / down</div><select data-k="padInvert"><option value="0">Normal</option><option value="1">Inverted</option></select></label>
        ${sl('padDead', 'Stick deadzone (centre)', 0.05, 0.35, 0.01)}${sl('padDeadOut', 'Stick deadzone (edge: full push from here)', 0, 0.2, 0.01)}
        ${sl('padSensX', 'Controller look speed: across', 0.3, 3, 0.05)}${sl('padSensY', 'Controller look speed: up / down', 0.3, 3, 0.05)}
        ${sl('padCurve', 'Controller response curve (1 linear · higher: finer aim near the centre)', 1, 3, 0.1)}
        ${sl('padTrigFire', 'Right trigger: fires from this pull', 0.05, 0.9, 0.05)}${sl('padTrigAim', 'Left trigger: aims from this pull', 0.05, 0.9, 0.05)}
        <label class="cs-card"><div class="cs-small cs-mut">Controller vibration (fire, hits, blasts; pads that support it)</div><select data-k="padVibe"><option value="1">Full</option><option value="0.5">Light</option><option value="0">Off</option></select></label>
        <div class="cs-card" style="grid-column:1/-1"><div class="cs-small cs-mut">What each button does in this layout. In menus: stick or d-pad moves, A picks, B goes back, LB / RB change tab, right stick scrolls, X steps a list back.</div><div id="padMapBox" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:4px 18px;margin-top:8px">${padMapHtml(S.padLayout)}</div></div>
        <label class="cs-card"><div class="cs-small cs-mut">Gyro aiming (phones: turn the phone to aim)</div><select data-k="gyro"><option value="0">Off</option><option value="1">Always</option><option value="2">Only while aiming</option></select></label>
        ${sl('gyroSens', 'Gyro speed', 0.3, 3, 0.05)}
        <label class="cs-card"><div class="cs-small cs-mut">Gyro direction</div><select data-k="gyroInv"><option value="0">Normal</option><option value="1">Inverted</option></select></label>
        ${sl('tSize', 'Touch button size', 0.75, 1.3, 0.05)}${sl('tAlpha', 'Touch button opacity', 0.25, 1, 0.05)}
        <label class="cs-card"><div class="cs-small cs-mut">Touch layout</div><select data-k="tLefty"><option value="0">Right-handed (fire on the right)</option><option value="1">Left-handed (mirrored)</option></select></label>
        <div class="cs-card"><div class="cs-small cs-mut">Touch buttons: drag fire, aim, jump, crouch, reload and the small-button block where your thumbs want them</div><button class="cs-btn" id="tArrange" style="min-height:44px;margin-top:6px">Arrange touch buttons</button></div>
        <label class="cs-card"><div class="cs-small cs-mut">Vibration (phones)</div><select data-k="haptics"><option value="1">On</option><option value="0">Off</option></select></label>
</div>
      <div class="cs-h">HUD</div><div class="cs-grid">
        <label class="cs-card"><div class="cs-small cs-mut">HUD layout. Minimal keeps health, armour, ammo, the crosshair, score and timer and three kill-feed rows; money shows only while you can buy, weapon slots for a moment after a change.</div><select data-k="hudMin"><option value="0">Full</option><option value="1">Minimal</option></select></label></div>
      <div class="cs-h">Comfort & content</div><div class="cs-grid">
        <label class="cs-card"><div class="cs-small cs-mut">Gore</div><select data-k="gore"><option value="2">Max: heads and limbs come off, bodies blow apart, blood everywhere</option><option value="1">Heavy: lots of blood, explosions gib</option><option value="0">Low: a little blood</option><option value="-1">Reduced violence: no blood or gore at all</option></select></label>
        <label class="cs-card"><div class="cs-small cs-mut">Hit effects: view shake, dulled hearing and ringing, the view closing in, heartbeat, breathing and voices when someone is hit. Your aim is unsteady after a hit at every setting. Reduced violence gets Reduced at most and no voices.</div><select data-k="hitFx"><option value="2">Full</option><option value="1">Reduced: about half of each</option><option value="0">Off</option></select></label></div>
      <div class="cs-h">Keys</div><div class="cs-card cs-small cs-mut">WASD move · F9 save clip · Shift sprint · Ctrl (or C) crouch · Z prone · Space jump · Mouse1 fire · Mouse2 scope / aim down sights (hold) · Q / E lean while aiming · R reload · E use / plant / defuse / pick up · G drop · B buy menu · 1-5 weapons · Q last weapon · Tab scoreboard · Y chat · U team chat · V X C radio · T emotes · F inspect · Esc menu</div><div class="cs-h">Credits</div><div class="cs-card cs-small" id="credBox" style="white-space:pre-wrap;max-height:240px;overflow:auto;user-select:text">Loading the list of artists...</div>`;
    B.querySelectorAll('[data-k]').forEach((e) => { if (e.tagName === 'SELECT') e.value = String(S[e.dataset.k]); e.oninput = e.onchange = () => { const k = e.dataset.k; S[k] = e.type === 'color' || k === 'crouchKey' || k === 'voicePack' || k === 'xStyle' || k === 'padLayout' ? e.value : +e.value; const v = $('#v_' + k, B); if (v) v.textContent = S[k]; this.h.saveSettings(S); drawXh($('#xPrev', B), S, 0); const xc = $('#xCode', B); if (xc) xc.value = xhCode(S);
      if (k === 'padLayout') { const ph = $('#padHelp', B); if (ph) ph.textContent = (PAD_LAYOUTS[S.padLayout] || PAD_LAYOUTS.default).help; const pm = $('#padMapBox', B); if (pm) pm.innerHTML = padMapHtml(S.padLayout); }
      if (k in GFX_DEFAULTS) gfxNote();
      if (k === 'gyro' && S.gyro && typeof DeviceMotionEvent !== 'undefined' && DeviceMotionEvent.requestPermission) DeviceMotionEvent.requestPermission().then((r) => { if (r !== 'granted') this.h.toast('Motion access was blocked: allow it in Safari settings to use gyro aiming'); }).catch(() => {}); }; });
    const gfxNote = () => { const n = $('#gfxNote', B); if (n) n.textContent = isCustomGfx(S) ? '· Custom' : '· as the profile'; }; gfxNote();
    { const gr = $('#gfxReset', B); if (gr) gr.onclick = () => { Object.assign(S, GFX_DEFAULTS); this.h.saveSettings(S); this.render(); this.h.toast('Graphics details are back to the profile'); }; }
    B.querySelectorAll('canvas[data-sprayprev]').forEach((c) => c.getContext('2d').drawImage(sprayCanvas(c.dataset.sprayprev), 0, 0, 80, 80));
    B.querySelectorAll('[data-kitplay]').forEach((b) => (b.onclick = () => { if (this.h.audio) playKit(this.h.audio, b.dataset.kitplay, 0.4); }));
    B.querySelectorAll('[data-kit]').forEach((b) => (b.onclick = () => { S.kit = b.dataset.kit; this.h.saveSettings(S); this.render(); }));
    B.querySelectorAll('[data-spray]').forEach((b) => (b.onclick = () => { S.spray = b.dataset.spray; this.h.saveSettings(S); this.render(); }));
    { const cb = $('#credBox', B); if (cb) Promise.all(['models/CREDITS.txt', 'snd/CREDITS.txt'].map((u) => fetch(u).then((r) => (r.ok ? r.text() : '')).catch(() => ''))).then(([t, s]) => { cb.textContent = 'Real 3D models in KYS:GO and the artists who made them (thank you):\n\n' + t.split('\n').slice(2).join('\n') + (s ? '\nGun sounds (real recordings):\n' + s.split('\n').slice(2).join('\n') : '') + '\nSkies and textures: Poly Haven (CC0). Body for the built soldier: MakeHuman (CC0). Animations: Mixamo.'; }); }
    { const ta = $('#tArrange', B); if (ta) ta.onclick = () => touchLayoutEditor(S.tPos, (L) => { S.tPos = L; this.h.saveSettings(S); this.h.toast(Object.keys(L).length ? 'Touch layout saved' : 'Touch buttons are back in their standard places'); }, { lefty: () => !!+S.tLefty, size: S.tSize }); }
    const xl = $('#xLoad', B); if (xl) xl.onclick = () => { try { Object.assign(S, xhParse($('#xCode', B).value)); this.h.saveSettings(S); this.render(); this.h.toast('Crosshair loaded'); } catch (e) { this.h.toast('That code isn\'t a crosshair code'); } };
    drawXh($('#xPrev', B), S, 0);
    $('#vTry', B).onclick = (e) => { e.preventDefault(); this.h.announce('planted'); };
    { const j = document.createElement('div'); j.className = 'cs-jump';   // one button per section, kept at the top
      for (const h of B.querySelectorAll('.cs-h')) { const b = document.createElement('button'); b.textContent = String((h.firstChild && h.firstChild.textContent) || h.textContent).split('(')[0].trim(); b.onclick = () => h.scrollIntoView({ block: 'start', behavior: 'smooth' }); j.appendChild(b); }
      B.prepend(j); }
  }
}

// Settings > Controller: the layout's buttons, triggers and bumpers first (gamepad.js padMap)
const padMapHtml = (id) => padMap(id).map(([b, a]) => `<div class="cs-small"><b style="color:var(--o)">${esc(b)}</b> · ${esc(a)}</div>`).join('');
const XH_KEYS = ['xSize', 'xGap', 'xThick', 'xOutline', 'xColor', 'xDyn', 'xDot', 'xStyle'];
export const xhCode = (S) => 'KYSXH-' + btoa(JSON.stringify(XH_KEYS.map((k) => S[k] ?? null))).replace(/=+$/, '');
// a pasted code is someone else's text: every value is checked to be the kind its setting takes (sizes are numbers in a
// sane range, the colour a hex colour, the shape one of the shapes) before it reaches the settings or the page
const XH_STYLES = ['classic', 't', 'circle', 'dot'];
export const xhParse = (code) => {
  const a = JSON.parse(atob(String(code).trim().replace(/^KYSXH-/, ''))); const o = {}; if (!Array.isArray(a)) return o;
  const rng = (v, lo, hi) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : null);
  XH_KEYS.forEach((k, i) => {
    const v = a[i]; if (v == null) return; let x = null;
    if (k === 'xColor') x = /^#[0-9a-f]{6}$/i.test(String(v)) ? String(v) : null;
    else if (k === 'xStyle') x = XH_STYLES.includes(v) ? v : null;
    else if (k === 'xDyn' || k === 'xDot') x = v ? 1 : 0;
    else x = rng(v, 0, k === 'xOutline' ? 4 : 40);
    if (x != null) o[k] = x;
  });
  return o;
};
export function drawXh(box, S, spread) {
  if (!box) return;
  const gap = S.xGap + 4 + (S.xDyn ? spread : 0), len = S.xSize, th = S.xThick, st = S.xStyle || 'classic';
  box.style.setProperty('--xc', S.xColor); box.style.setProperty('--xo', S.xOutline);
  const dot = S.xDot || st === 'dot' ? `<i style="left:${-th / 2}px;top:${-th / 2}px;width:${th}px;height:${th}px"></i>` : '';
  if (st === 'dot') { box.innerHTML = dot; return; }
  if (st === 'circle') { const r = gap + len / 2; box.innerHTML = `<i style="left:${-r}px;top:${-r}px;width:${r * 2}px;height:${r * 2}px;background:transparent!important;border:${th}px solid var(--xc);border-radius:50%;box-sizing:border-box"></i>${dot}`; return; }
  box.innerHTML = `<i style="left:${gap}px;top:${-th / 2}px;width:${len}px;height:${th}px"></i><i style="left:${-gap - len}px;top:${-th / 2}px;width:${len}px;height:${th}px"></i>
    <i style="top:${gap}px;left:${-th / 2}px;width:${th}px;height:${len}px"></i>${st === 't' ? '' : `<i style="top:${-gap - len}px;left:${-th / 2}px;width:${th}px;height:${len}px"></i>`}${dot}`;
}

// ======================================================================================================================
// in-match HUD
// ======================================================================================================================
export class Hud {
  constructor(settings) {
    injectCss(); this.S = settings;
    this.el = document.createElement('div'); this.el.className = 'cs cs-hud';
    this.el.innerHTML = `<div class="tl"><canvas class="radar" width="190" height="190"></canvas><div class="loc"></div><div class="money"></div><div class="buyic"></div></div>
      <div class="top"><div class="team" id="hT"></div><div class="scoreb" id="hsT" style="color:var(--tt)">0</div><div class="timer" id="hTime">0:00</div><div class="scoreb" id="hsCT" style="color:var(--ct)">0</div><div class="team" id="hCT"></div></div>
      <div class="feed"></div><div class="center"></div><div class="prog" style="display:none"><span></span><div class="cs-bar"><i></i></div></div><div class="hint" style="display:none"></div>
      <div class="chat"></div><div class="spec" style="display:none"></div><div class="dmgdir"></div>
      <div class="bl"><div class="stat" id="hHp"><span class="ic">✚</span><span>100</span></div><div class="stat" id="hAr"><span class="ic">⛨</span><span>0</span></div></div>
      <div class="br"><div class="slots"></div><div class="ammo"></div></div><div class="cs-xh"></div>`;
    document.body.appendChild(this.el);
    this.hm = document.createElement('div'); this.hm.className = 'cs-hm'; this.hm.innerHTML = '<i></i><i></i><i></i><i></i>'; document.body.appendChild(this.hm);
    this.scope = document.createElement('div'); this.scope.className = 'cs-scope'; document.body.appendChild(this.scope);
    this.ads = document.createElement('div'); this.ads.className = 'cs-ads'; document.body.appendChild(this.ads);
    this.flash = document.createElement('div'); this.flash.className = 'cs-flash'; document.body.appendChild(this.flash);
    this.hurtEl = document.createElement('div'); this.hurtEl.className = 'cs-hurt'; document.body.appendChild(this.hurtEl);
    this.radar = $('canvas.radar', this.el); this.rg = this.radar.getContext('2d');
    this.setMin(settings && settings.hudMin);
    this.q = (s) => $(s, this.el);
    this.last = {};
  }
  destroy() { for (const e of [this.el, this.scope, this.ads, this.flash, this.hurtEl, this.panel, this.radioEl, this.chatIn, this.hm]) if (e) e.remove(); }
  set(k, sel, v, prop = 'textContent') { if (this.last[k] === v) return; this.last[k] = v; const e = this.q(sel); if (e) e[prop] = v; }
  vitals(hp, armor, helmet) {
    this.set('hp', '#hHp span:last-child', String(Math.max(0, Math.round(hp)))); this.set('hpLow', '#hHp', hp <= 20 && hp > 0 ? 'stat low' : 'stat', 'className');
    this.set('ar', '#hAr span:last-child', String(Math.round(armor))); this.set('arIc', '#hAr .ic', helmet ? '⛑' : '⛨');
  }
  money(m, canBuy, buyKey = 'B') { this.set('money', '.money', '$' + m); this.set('moneyC', '.money', canBuy ? 'money buy' : 'money', 'className'); this.set('buy', '.buyic', canBuy ? '🛒 Buy menu: ' + buyKey : ''); }
  // frac: rounds left in the magazine as a share of a full one (null: no magazine). The slots show for a moment after a
  // change on the minimal HUD.
  ammo(txt, slots, frac = null) {
    this.set('ammo', '.ammo', txt, 'innerHTML'); this.set('ammoC', '.ammo', frac == null || frac > 0.25 ? 'ammo' : frac <= 0 ? 'ammo empty' : 'ammo low', 'className');
    if (this.last.slots !== slots) { const sl = this.q('.slots'); if (sl) { sl.classList.add('peek'); clearTimeout(this.pt); this.pt = setTimeout(() => sl.classList.remove('peek'), 2200); } }
    this.set('slots', '.slots', slots, 'innerHTML');
  }
  setMin(on) { this.el.classList.toggle('min', !!on); }
  loc(n) { this.set('loc', '.loc', n || ''); }
  timer(t, bomb, score, teams, myTeam) {
    this.set('time', '#hTime', bomb ? '💣' : fmtT(t)); this.q('#hTime').classList.toggle('bomb', !!bomb);
    this.set('sT', '#hsT', String(score.T)); this.set('sCT', '#hsCT', String(score.CT));
    const icons = (list, col) => list.map((a) => `<i style="background:${col}" class="${a ? '' : 'dead'}"></i>`).join('');
    this.set('tT', '#hT', icons(teams.T, 'var(--tt)'), 'innerHTML'); this.set('tCT', '#hCT', icons(teams.CT, 'var(--ct)'), 'innerHTML');
  }
  // a hit landed: the X flashes round the crosshair (yellow on a headshot, red on the kill)
  hitmark(kind = '') { const h = this.hm; if (!h) return; h.className = 'cs-hm'; void h.offsetWidth; h.className = 'cs-hm on ' + kind; }
  xh(spread, show) { const b = this.q('.cs-xh'); b.style.display = show ? '' : 'none'; const k = Math.round(spread); if (this.last.xs === k && this.last.xS === this.S) return; this.last.xs = k; drawXh(b, this.S, k); }
  setScope(on, ret = 'duplex') {
    this.scope.style.display = on ? 'block' : 'none';
    if (on && this.scopeRet !== ret) { this.scopeRet = ret; this.scope.className = 'cs-scope ret'; this.scope.innerHTML = RETICLES[ret] || RETICLES.duplex; }
  }
  // aiming down sights through an optic: the reticle sits at screen centre (the sight line is the view line)
  setAds(kind) {
    if (this.adsKind === kind) return; this.adsKind = kind;
    this.ads.style.display = kind ? 'block' : 'none'; this.ads.innerHTML = kind ? (ADS_RET[kind] || '') : ''; this.ads.className = 'cs-ads ' + (kind || '');
  }
  feed(e, mineId) {
    const box = this.q('.feed'), row = document.createElement('div'); row.className = 'kf' + (e.kid === mineId || e.vid === mineId ? ' mine' : '');
    const n = (t, team) => { const s = document.createElement('span'); s.textContent = t; s.style.color = team === 'CT' ? 'var(--ct)' : 'var(--tt)'; return s; };
    if (e.killer) row.appendChild(n(e.killer, e.kteam));
    if (e.assist) { const a = document.createElement('span'); a.textContent = '+ ' + e.assist; a.style.opacity = .8; row.appendChild(a); }
    const w = document.createElement('img'); w.className = 'wpn'; w.src = weaponIcon(W_BY_ID[e.weapon] || G_BY_ID[e.weapon] ? e.weapon : 'bomb'); w.title = itemName(e.weapon) || e.weapon; w.style.cssText = 'height:16px;padding:0 4px;opacity:.95'; row.appendChild(w);
    for (const [on, t] of [[e.wallbang, '⟂'], [e.head, '☠']]) if (on) { const x = document.createElement('span'); x.textContent = t; x.style.color = '#fff'; row.appendChild(x); }
    row.appendChild(n(e.victim, e.vteam));
    box.appendChild(row); while (box.children.length > 6) box.firstChild.remove();
    setTimeout(() => row.remove(), 7000);
  }
  banner(text, sub = '', ms = 3000) { const c = this.q('.center'); c.innerHTML = ''; if (!text) return; const b = document.createElement('div'); b.className = 'banner'; b.textContent = text; if (sub) { const s = document.createElement('small'); s.textContent = sub; b.appendChild(s); } c.appendChild(b); clearTimeout(this.bt); if (ms) this.bt = setTimeout(() => { c.innerHTML = ''; }, ms); }
  progress(label, frac) { const p = this.q('.prog'); if (label == null) { p.style.display = 'none'; return; } p.style.display = ''; $('span', p).textContent = label; $('i', p).style.width = Math.round(frac * 100) + '%'; }
  hint(t) { const h = this.q('.hint'); h.style.display = t ? '' : 'none'; if (t) h.textContent = t; }
  spec(t) { const h = this.q('.spec'); h.style.display = t ? '' : 'none'; if (t) h.textContent = t; }
  chat(name, team, text, teamOnly) { const box = this.q('.chat'), d = document.createElement('div'); const n = document.createElement('b'); n.textContent = (teamOnly ? '(Team) ' : '') + name + ': '; n.style.color = team === 'CT' ? 'var(--ct)' : 'var(--tt)'; d.appendChild(n); d.appendChild(document.createTextNode(text)); box.appendChild(d); while (box.children.length > 6) box.firstChild.remove(); setTimeout(() => d.remove(), 9000); }
  bloodScreen(dmg, gore) {   // gore: splats on the screen that run and fade (more of them the harder the hit)
    if (!gore) return;
    const n = Math.min(gore > 1 ? 4 : 2, 1 + Math.floor((dmg || 10) / 25));
    for (let k = 0; k < n; k++) {
      const d = document.createElement('div'), sz = 90 + Math.random() * 160 * (gore > 1 ? 1.4 : 1), x = Math.random() < 0.5 ? Math.random() * 30 : 70 + Math.random() * 30;
      d.style.cssText = `position:fixed;left:calc(${x}vw - ${sz / 2}px);top:calc(${10 + Math.random() * 75}vh - ${sz / 2}px);width:${sz}px;height:${sz * 1.15}px;z-index:19;pointer-events:none;border-radius:46% 54% 42% 58%/55% 45% 60% 40%;`
        + `background:radial-gradient(circle at 45% 40%,rgba(150,0,0,.85),rgba(110,0,0,.7) 45%,rgba(70,0,0,0) 70%);filter:blur(1px);opacity:.95;transition:opacity 2.6s ease-in,transform 2.6s ease-in;transform:translateY(0) rotate(${Math.random() * 360}deg)`;
      document.body.appendChild(d);
      requestAnimationFrame(() => { d.style.opacity = '0'; d.style.transform += ' translateY(40px)'; });
      setTimeout(() => d.remove(), 2800);
    }
  }
  // a hit from a direction: angle is where it came from relative to the view (radians, clockwise from straight ahead);
  // with the shooter's world bearing and the view's yaw the arc keeps pointing at them as you turn (dmgTick each frame).
  // Four arcs, reused: a fifth hit takes the oldest. Stronger hits start brighter; each fades over 1.4 s.
  hurt(angle, bearing = null, yaw = 0, dmg = 25) {
    this.hurtEl.style.opacity = 1; setTimeout(() => (this.hurtEl.style.opacity = 0), 200);
    if (angle == null) return;
    const box = this.q('.dmgdir'); if (!this.arcs) { this.arcs = []; for (let k = 0; k < 4; k++) { const i = document.createElement('i'); box.appendChild(i); this.arcs.push({ el: i, t: 0, b: 0, rel: 0, k: 0, track: false, sh: '' }); } }
    let a = this.arcs[0]; for (const x of this.arcs) if (x.t < a.t) a = x;
    a.t = 1.4; a.k = Math.min(1, 0.55 + (dmg | 0) / 60); a.track = bearing != null && Number.isFinite(bearing); a.b = a.track ? bearing : 0; a.rel = a.track ? angle - (yaw - bearing) : angle;
    this.dmgTick(yaw, 0);
  }
  dmgTick(yaw, dt) {
    if (!this.arcs) return;
    for (const a of this.arcs) {
      if (a.t <= 0 && a.sh === '0') continue;
      a.t = Math.max(0, a.t - dt); const op = a.t <= 0 ? '0' : Math.min(1, a.t / 0.9 * a.k).toFixed(2);
      const r = (a.track ? yaw - a.b + a.rel : a.rel).toFixed(3);
      if (op !== a.sh) { a.el.style.opacity = op; a.sh = op; }
      if (op !== '0') a.el.style.transform = `rotate(${r}rad)`;
    }
  }
  flashAmt(a) { this.flash.style.opacity = Math.max(0, Math.min(1, a)); }
  // ---- radar ----
  radarBase(W) {
    const c = document.createElement('canvas'); c.width = W.w * 2; c.height = W.d * 2; const g = c.getContext('2d');
    for (let z = 0; z < W.d; z++) for (let x = 0; x < W.w; x++) { const i = z * W.w + x, open = W.flag[i] === 2 || W.flag[i] === 3; const h = W.h[i];
      g.fillStyle = W.flag[i] === 3 ? '#a33' : open ? `rgb(${120 + h * 20},${118 + h * 20},${108 + h * 18})` : h < 3 ? '#4a4d52' : '#1c1f24'; g.fillRect(x * 2, z * 2, 2, 2); }
    g.font = 'bold 18px system-ui'; g.fillStyle = '#ff6a4a'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const [n, r] of Object.entries(W.B.sites)) g.fillText(n, (r[0] + r[2]), (r[1] + r[3]));
    this.base = c; this.W = W;
  }
  drawRadar(me, list, bomb) {
    const g = this.rg, R = 190, scale = 2 * 1.7;
    g.clearRect(0, 0, R, R); g.save(); g.beginPath(); g.rect(0, 0, R, R); g.clip();
    g.translate(R / 2, R / 2); g.rotate(me.yaw); g.scale(scale / 2, scale / 2); g.translate(-me.x * 2, -me.z * 2);
    g.globalAlpha = 0.85; g.drawImage(this.base, 0, 0); g.globalAlpha = 1;
    const dot = (x, z, col, r = 5) => { g.fillStyle = col; g.beginPath(); g.arc(x * 2, z * 2, r, 0, 7); g.fill(); g.strokeStyle = '#000'; g.lineWidth = 1; g.stroke(); };
    for (const p of list) if (p.alive) dot(p.x, p.z, p.team === 'CT' ? '#5d9cec' : '#e0a83a', p.spotted ? 4 : 4);
    if (bomb) { g.fillStyle = bomb.s === 'planted' ? '#ff3a2a' : '#ffd45a'; g.fillRect(bomb.x * 2 - 4, bomb.z * 2 - 4, 8, 8); }
    g.restore();
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(R / 2, R / 2 - 7); g.lineTo(R / 2 - 5, R / 2 + 5); g.lineTo(R / 2 + 5, R / 2 + 5); g.fill();
  }
  // ---- buy menu ----
  buyMenu(open, ctx) {
    if (!open) { if (this.panel && this.panel.dataset.k === 'buy') { this.panel.remove(); this.panel = null; } return; }
    if (this.panel) this.panel.remove();
    const p = document.createElement('div'); p.className = 'cs cs-panel cs-buy'; p.dataset.k = 'buy'; this.panel = p;
    const render = () => {
      const { team, money, owned, ctRifle, ctPistol } = ctx();
      let n = 0;
      p.innerHTML = `<div class="cs-row" style="margin-bottom:10px"><b style="font-size:18px">BUY MENU</b><span class="cs-mut">${team === 'T' ? 'Terrorists' : 'Counter-Terrorists'}</span><span style="flex:1"></span><b style="color:#7ed957;font-size:18px">$${money}</b><button class="cs-btn alt sm" data-close>✕</button></div>
        <div class="cats">${BUY_MENU.map((cat, ci) => `<div class="cat"><h4>${ci + 1} · ${esc(cat.name)}</h4>${cat.items.filter((i) => forTeam(i, team)).filter((i) => !(team === 'CT' && ((i === 'm4a4' && ctRifle === 'm4a1s') || (i === 'm4a1s' && ctRifle !== 'm4a1s') || (i === 'usp' && ctPistol === 'p2000') || (i === 'p2000' && ctPistol !== 'p2000'))))
          .map((i, k) => { n++; const price = itemPrice(i); return `<button class="it ${money < price ? 'no' : ''} ${owned.has(i) ? 'no' : ''}" data-buy="${i}"><span><span class="k">${k + 1}</span>${esc(itemName(i))}</span><span class="p">$${price}</span></button>`; }).join('')}</div>`).join('')}</div>
        <div class="cs-mut cs-small" style="margin-top:8px">Click to buy · or press the category number then the item number · B / Esc to close</div>`;
      p.querySelectorAll('[data-buy]').forEach((b) => (b.onclick = () => ctx().buy(b.dataset.buy)));
      $('[data-close]', p).onclick = () => ctx().close();
    };
    render(); this.panelRender = render;
    document.body.appendChild(p);
  }
  // ---- scoreboard ----
  scoreboard(show, d) {
    if (!show) { if (this.panel && this.panel.dataset.k === 'sb') { this.panel.remove(); this.panel = null; } return; }
    if (!this.panel || this.panel.dataset.k !== 'sb') { if (this.panel) this.panel.remove(); this.panel = document.createElement('div'); this.panel.className = 'cs cs-panel cs-sb'; this.panel.dataset.k = 'sb'; document.body.appendChild(this.panel); }
    const rows = (team) => d.players.filter((p) => p.team === team).sort((a, b) => num(b.score) - num(a.score)).map((p) => `<tr class="${team} ${p.alive ? '' : 'dead'} ${p.id === d.me ? 'me' : ''}"><td>${p.bot ? '🤖 ' : ''}${esc(p.name)}</td><td>${d.myTeam === team ? '$' + num(p.money) : ''}</td><td>${num(p.k)}</td><td>${num(p.a)}</td><td>${num(p.d)}</td><td>${num(p.mvp) ? '★' + num(p.mvp) : ''}</td><td>${num(p.score)}</td><td>${p.bot ? 'BOT' : (p.ping | 0)}</td></tr>`).join('');
    const hist = (d.history || []).map((h) => `<i style="background:${h.w === 'T' ? 'var(--tt)' : h.w === 'CT' ? 'var(--ct)' : '#555'}" title="${esc(h.r)}">${h.r === 'bomb' ? '💥' : h.r === 'defuse' ? '✂' : h.r === 'time' ? '⏱' : ''}</i>`).join('');
    this.panel.innerHTML = `<div class="cs-row"><b>${esc(d.title)}</b><span style="flex:1"></span><span>Round ${num(d.round)}</span></div><div class="hist">${hist}</div>
      <table><tr class="cs-mut"><th>Counter-Terrorists · ${num(d.score && d.score.CT)}</th><th>Money</th><th>K</th><th>A</th><th>D</th><th>MVP</th><th>Score</th><th>Ping</th></tr>${rows('CT')}
      <tr class="cs-mut"><th>Terrorists · ${num(d.score && d.score.T)}</th><th></th><th></th><th></th><th></th><th></th><th></th><th></th></tr>${rows('T')}</table>`;
  }
  radio(open, team, onPick) {
    if (this.radioEl) { this.radioEl.remove(); this.radioEl = null; }
    if (!open) return;
    const r = document.createElement('div'); r.className = 'cs cs-radio'; r.innerHTML = RADIO[open].map((t, k) => `<div><b style="color:var(--o)">${k + 1}</b> ${esc(t)}</div>`).join('') + '<div class="cs-mut cs-small">0 / Esc: close</div>';
    document.body.appendChild(r); this.radioEl = r; this.radioPick = (k) => { const t = RADIO[open][k]; if (t) onPick(t); this.radio(null); };
  }
  emoteWheel(list, onPick) {
    if (this.radioEl) { this.radioEl.remove(); this.radioEl = null; }
    if (!list) return;
    const r = document.createElement('div'); r.className = 'cs cs-radio'; r.innerHTML = '<b>EMOTES</b>' + list.map((e, k) => `<div><b style="color:var(--o)">${k + 1}</b> ${esc(e.name)}</div>`).join('') + '<div class="cs-mut cs-small">0 / Esc: close · unlock more in the free pass</div>';
    document.body.appendChild(r); this.radioEl = r; this.radioPick = (k) => { const e = list[k]; if (e) onPick(e); this.emoteWheel(null); };
  }
  chatInput(teamOnly, onSend) {
    if (this.chatIn) this.chatIn.remove();
    const i = document.createElement('input'); i.className = 'cs cs-chatin'; i.maxLength = 120; i.placeholder = teamOnly ? 'Say to team…' : 'Say to all…';
    i.style.cssText += ';background:#0d1117;border:1px solid #2c3442;color:#fff;border-radius:6px;padding:8px';
    document.body.appendChild(i); this.chatIn = i; setTimeout(() => i.focus(), 0);
    i.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') { const t = i.value.trim(); if (t) onSend(t, teamOnly); i.remove(); this.chatIn = null; } if (e.key === 'Escape') { i.remove(); this.chatIn = null; } };
  }
  pauseMenu(open, h) {
    if (this.panel && this.panel.dataset.k === 'pause') { this.panel.remove(); this.panel = null; }
    if (!open) return;
    const p = document.createElement('div'); p.className = 'cs cs-panel'; p.dataset.k = 'pause'; this.panel = p;
    p.innerHTML = `<div style="display:flex;flex-direction:column;gap:8px;min-width:260px"><b style="font-size:18px">PAUSED</b><div class="cs-mut cs-small">${esc(h.info)}</div>
      <button class="cs-btn" data-r>RESUME</button>${h.invite ? `<button class="cs-btn alt" data-inv>COPY INVITE LINK</button>` : ''}
      <label class="cs-small cs-mut">Sensitivity <input type="range" min="0.2" max="6" step="0.05" value="${h.S.sens}" data-sens style="width:100%"></label>
      ${h.clip ? `<button class="cs-btn alt" data-clip>SAVE CLIP (F9)</button>` : ''}
      ${h.admin ? `<button class="cs-btn alt" data-rh>RECOIL HELP: ${h.S.recoilHelp ? 'ON' : 'OFF'}</button>` : ''}
      <button class="cs-btn alt" data-q>LEAVE MATCH</button></div>`;
    document.body.appendChild(p);
    $('[data-r]', p).onclick = h.resume; $('[data-q]', p).onclick = h.quit;
    const inv = $('[data-inv]', p); if (inv) inv.onclick = () => { const t = document.createElement('textarea'); t.value = h.invite; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); } catch (e) { /* old browsers */ } t.remove(); inv.textContent = 'COPIED: ' + h.code; };
    $('[data-sens]', p).oninput = (e) => h.setSens(+e.target.value);
    const cl = $('[data-clip]', p); if (cl) cl.onclick = () => { h.clip(); cl.disabled = true; };
    const rh = $('[data-rh]', p); if (rh) rh.onclick = () => { h.setRecoilHelp(!h.S.recoilHelp); rh.textContent = 'RECOIL HELP: ' + (h.S.recoilHelp ? 'ON' : 'OFF'); };
  }
  // the match replay's controls: play / pause, a seek bar, speed, whose eyes (or a free camera), exit
  replayBar(on, h) {
    let el = document.querySelector('.cs-rpbar');
    if (this.el) this.el.classList.toggle('rp', !!on);   // watching a replay: only the scores, the feed and the timer stay up
    if (!on) { if (el) el.remove(); return null; }
    if (!document.getElementById('cs-rp-css')) { const st = document.createElement('style'); st.id = 'cs-rp-css'; st.textContent = '.cs-hud.rp>*:not(.top):not(.feed):not(.tl){display:none!important}.cs-hud.rp .tl>*:not(.radar){display:none!important}'; document.head.appendChild(st); }
    if (!el) {
      el = document.createElement('div'); el.className = 'cs cs-rpbar';
      el.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:60;background:rgba(10,12,16,.86);border:1px solid rgba(255,255,255,.16);border-radius:12px;padding:8px 12px;display:flex;flex-wrap:wrap;gap:8px;align-items:center;color:#fff;font:13px system-ui;width:min(820px,94vw)';
      el.innerHTML = `<button class="cs-btn sm" data-pp style="min-width:64px">Pause</button><input type="range" data-seek min="0" max="1000" value="0" style="flex:1;min-width:160px"><span data-tm style="min-width:86px;text-align:center">0:00</span>
        <select data-sp>${[0.25, 0.5, 1, 2, 4].map((v) => `<option value="${v}" ${v === 1 ? 'selected' : ''}>${v}×</option>`).join('')}</select>
        <select data-fo><option value="">🎥 Free camera</option>${h.players.map((p) => `<option value="${esc(p.id)}">👁 ${esc(p.name)}</option>`).join('')}</select><button class="cs-btn alt sm" data-x>EXIT</button>
        <div class="cs-mut cs-small" style="width:100%;text-align:center">Free camera: WASD fly · Q/E down/up · Shift fast · drag to look</div>`;
      document.body.appendChild(el);
      $('[data-pp]', el).onclick = () => h.toggle(); $('[data-x]', el).onclick = () => h.exit();
      $('[data-seek]', el).oninput = (e) => h.seek(+e.target.value / 1000);
      $('[data-sp]', el).onchange = (e) => h.speed(+e.target.value); $('[data-fo]', el).onchange = (e) => h.follow(e.target.value);
    }
    const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
    return (t, total, playing, follow) => {
      const sk = $('[data-seek]', el); if (document.activeElement !== sk) sk.value = String(Math.round(t / Math.max(1, total) * 1000));
      $('[data-tm]', el).textContent = `${fmt(t)} / ${fmt(total)}`; $('[data-pp]', el).textContent = playing ? 'Pause' : 'Play';
      const fo = $('[data-fo]', el); if (document.activeElement !== fo && fo.value !== (follow || '')) fo.value = follow || '';
    };
  }
  endScreen(d, onDone) {
    if (this.panel) this.panel.remove();
    const p = document.createElement('div'); p.className = 'cs cs-panel'; p.dataset.k = 'end'; this.panel = p;
    p.innerHTML = `<div style="min-width:min(520px,90vw)"><b style="font-size:24px">${esc(d.title)}</b><div style="font-size:20px;margin:6px 0">T ${num(d.score && d.score.T)} : ${num(d.score && d.score.CT)} CT</div>
      <div class="cs-grid" style="margin:10px 0">${[['Kills', d.me.k], ['Deaths', d.me.d], ['Assists', d.me.a], ['MVPs', d.me.mvp], ['HS', d.me.hs]].map(([n, v]) => `<div class="cs-card"><div class="cs-mut cs-small">${n}</div><b style="font-size:20px">${num(v)}</b></div>`).join('')}</div>
      <div id="eRew" class="cs-coin" style="font-size:18px">Adding up your rewards…</div><div class="cs-row" style="margin-top:12px"><button class="cs-btn" data-d>CONTINUE</button>${d.replay ? '<button class="cs-btn alt" data-rp>▶ WATCH REPLAY</button>' : ''}</div></div>`;
    document.body.appendChild(p); $('[data-d]', p).onclick = onDone;
    const rpb = $('[data-rp]', p); if (rpb) rpb.onclick = () => { p.style.display = 'none'; d.replay(() => { p.style.display = ''; }); };
    return (txt) => { const e = $('#eRew', p); if (e) e.textContent = txt; };
  }
}
export { WEAPONS, G_BY_ID, GEAR_BY_ID, KNIFE_BY_ID };
