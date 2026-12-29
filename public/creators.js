// GROW-08: the creator program's page (#/creators): the rules, a draft check, the member's link and the record of posts.
// The server refuses it while the program is off. Data and words: src/billing/creators.js.
const WORD = { waiting: 'Waiting for us', approved: 'Approved', stopped: 'Stopped', ok: 'Fine', fix: 'Please fix' }, TONE = { approved: 'pos', ok: 'pos', fix: 'warn', stopped: 'warn' };
export function registerCreators(routes, H) {
  routes.creators = async view => {
    let d = await H.api('/creators'); const { esc } = H, $ = s => H.$(s, view), pill = s => `<span class="pill ${TONE[s] || ''}">${WORD[s] || ''}</span>`;
    const draw = () => {
      const ok = d.status === 'approved', join = d.status !== 'stopped' && (!d.status || d.again);
      view.innerHTML = `<h1>Creator program</h1><p class="mu">Show people how Brightolio works, and say clearly that you are paid for it.</p>
      ${d.status ? `<section class="card"><h2>Your status ${pill(d.status)}</h2>${d.note ? `<p>${esc(d.note)}</p>` : ''}${d.link ? `<label>Your link<div class="refbox"><input id="crLink" readonly value="${esc(d.link)}"><button type="button" id="crCopy">Copy</button></div></label><p>${d.joined} joined, ${d.paying} subscribed.</p><p class="mu">Put this at the start of every post: <b>${esc(d.label)}</b></p><div class="err"></div>` : ''}</section>` : ''}
      <section class="card"><h2>The rules</h2><ol>${d.rules.map(([t, x]) => `<li><b>${esc(t)}.</b> ${esc(x)}</li>`).join('')}</ol>
        ${join ? `<form id="crJoin">${d.again ? '<p class="banner">The rules changed. Read them again to keep your link.</p>' : ''}<label>Link to your channel or profile<input name="channel" type="url" required maxlength="500" placeholder="https://" value="${esc(d.channel)}"></label><label class="check"><input type="checkbox" name="agree"> I read the rules and will follow them in every post.</label><button>${d.again ? 'Accept the new rules' : 'Apply'}</button><div class="err" role="alert"></div></form>` : ''}</section>
      <section class="card"><h2>Check a draft</h2><p class="mu">Finds common problems. It is not an approval.</p><form id="crCheck"><label>Your text<textarea name="text" rows="5" maxlength="10000"></textarea></label><button class="ghost">Check</button><div class="err" role="alert"></div></form><div id="crFix" role="status"></div></section>
      ${ok ? `<section class="card"><h2>Your posts</h2><form id="crPost" class="row"><label>Link to the post<input name="url" type="url" required maxlength="500" placeholder="https://"></label><button>Add</button></form><div class="err" id="crPostErr" role="alert"></div>${d.posts.length ? `<ul class="ablist">${d.posts.map(p => `<li><div><a href="${esc(H.safeUrl(p.url))}" target="_blank" rel="noopener noreferrer">${esc(p.url)}</a><span class="mu">${H.date(p.at)}${p.note ? ' · ' + esc(p.note) : ''}</span></div>${pill(p.state)}</li>`).join('')}</ul>` : '<p class="mu">No posts yet.</p>'}</section>` : ''}`;
      const act = (f, go, out) => { if (!$(f)) return; $(f).onsubmit = e => e.preventDefault(); H.act($(f + ' button'), () => go($(f)), out || $(f + ' .err')); };
      if ($('#crCopy')) H.act($('#crCopy'), async () => { await navigator.clipboard.writeText(d.link).catch(() => { $('#crLink').select(); document.execCommand('copy'); }); return 'Link copied'; });
      act('#crJoin', async f => { d = await H.api('/creators/apply', { body: { channel: f.channel.value, agree: f.agree.checked } }); draw(); return ''; });
      act('#crCheck', async f => { const r = await H.api('/creators/check', { body: { text: f.text.value } }); $('#crFix').innerHTML = r.fix.length ? `<ul>${r.fix.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p>No common problems found. You are still responsible for the post.</p>'; return ''; });
      act('#crPost', async f => { d = await H.api('/creators/posts', { body: { url: f.url.value } }); draw(); return ''; }, $('#crPostErr'));
    };
    draw();
  };
}
