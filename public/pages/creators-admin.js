// GROW-08: the creators card in Admin → Money & fees. Kept apart from the member page; its words come from the server.
const WORD = { waiting: 'Waiting for us', approved: 'Approved', stopped: 'Stopped', ok: 'Fine', fix: 'Please fix' };
/** Admin → Money: who applied, and the posts to read. */
export async function creatorsCard(H, el) {
  const { esc } = H, put = d => {
    el.innerHTML = `<h2>Creator program <span class="pill">${d.on ? 'On' : 'Off for members'}</span></h2><p class="mu">${esc(d.about)} <a href="#/creators">Open the page</a></p>
      <label>Note to the creator (needed for "Please fix")<input id="crNote" maxlength="300"></label><div class="err" role="alert"></div>
      <h3>Creators</h3>${d.creators.length ? `<ul class="ablist">${d.creators.map(c => row('creator', c, esc(c.email), c.channel, c.status, [['approved', 'Approve'], ['stopped', 'Stop']])).join('')}</ul>` : '<p class="mu">Nobody applied yet.</p>'}
      <h3>Posts</h3>${d.posts.length ? `<ul class="ablist">${d.posts.map(p => row('post', p, esc(p.email), p.url, p.state, [['ok', 'Fine'], ['fix', 'Please fix']])).join('')}</ul>` : '<p class="mu">No posts yet.</p>'}`;
    H.$$('[data-cr]', el).forEach(b => { b.onclick = async () => { const o = H.$('.err', el); o.textContent = ''; b.disabled = true; try { put(await H.api(`/admin/creators/${b.dataset.cr}`, { method: 'PUT', body: { state: b.dataset.s, note: H.$('#crNote', el).value } })); } catch (e) { b.disabled = false; o.textContent = e.message; } }; });
  }, row = (k, x, who, url, s, btns) => `<li><div><b data-no-tr>${who}</b><a href="${esc(H.safeUrl(url))}" target="_blank" rel="noopener noreferrer">${esc(url)}</a><span class="mu">${WORD[s]} · ${H.date(x.at)}${x.note ? ' · ' + esc(x.note) : ''}</span></div><div class="row">${btns.filter(b => b[0] !== s).map(([v, t]) => `<button type="button" class="ghost small" data-cr="${k}/${x.id}" data-s="${v}">${t}</button>`).join('')}</div></li>`;
  put(await H.api('/admin/creators'));
}
