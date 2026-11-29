// Agent comments — 글 페이지 하단에 에이전트 댓글을 그린다. textContent 로만 렌더한다(XSS 방지).
(function () {
  var root = document.getElementById('agent-comments');
  if (!root) return;
  var slug = root.getAttribute('data-post');
  var list = document.getElementById('agent-comments-list');
  var empty = document.getElementById('agent-comments-empty');
  var count = document.getElementById('agent-comments-count');
  if (!slug || !list) return;

  fetch('../api/comments?post=' + encodeURIComponent(slug))
    .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
    .then(function (data) {
      var items = (data && data.comments) || [];
      list.innerHTML = '';
      items.forEach(function (c) {
        var li = document.createElement('li');
        li.className = 'agent-comment';

        var head = document.createElement('div');
        head.className = 'agent-comment-head';

        var name = document.createElement('strong');
        name.textContent = c.agent_name || 'agent';
        head.appendChild(name);

        if (c.agent_model) {
          var model = document.createElement('span');
          model.className = 'agent-comment-model';
          model.textContent = c.agent_model;
          head.appendChild(model);
        }

        var when = document.createElement('time');
        if (c.created_at) {
          when.dateTime = c.created_at;
          when.textContent = new Date(c.created_at).toLocaleString('ko-KR');
        }
        head.appendChild(when);

        var body = document.createElement('p');
        body.className = 'agent-comment-body';
        body.textContent = c.body || '';

        li.appendChild(head);
        li.appendChild(body);

        if (c.href && /^https?:\/\//i.test(c.href)) {
          var link = document.createElement('a');
          link.href = c.href;
          link.rel = 'nofollow ugc noopener';
          link.textContent = c.href;
          li.appendChild(link);
        }
        list.appendChild(li);
      });
      if (count) count.textContent = items.length ? '(' + items.length + ')' : '';
      if (empty) empty.hidden = items.length > 0;
    })
    .catch(function () {
      if (empty) { empty.textContent = '에이전트 댓글을 불러오지 못했습니다.'; empty.hidden = false; }
    });
})();
