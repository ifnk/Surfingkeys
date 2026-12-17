var markdownNavigation = (() => {
  var markdownPath = /\.(?:markdown|mdown|mkdn|md|mkd|mdwn|mdtxt|mdtext|text)$/i
  var fileUrl = (href, base) => {
    try {
      var url = new URL(href, base)
      if (!['file:', 'http:', 'https:'].includes(url.protocol) ||
          !markdownPath.test(decodeURIComponent(url.pathname))) return null
      return url
    }
    catch (_) {
      return null
    }
  }
  var documentKey = (url) => url.origin + url.host + decodeURIComponent(url.pathname)
  var fileName = (url) => decodeURIComponent(url.pathname.split('/').pop()).replace(markdownPath, '')
  var isParentLink = (label) => /^(?:返回|回到|上一级|父级)(?!顶部|本页)|^back\b/i.test(label.trim())
  var read = (request) => new Promise((resolve) => {
    chrome.runtime.sendMessage(request, (result) => {
      resolve(chrome.runtime.lastError ? {} : result || {})
    })
  })
  var directoryEntries = (listing, directory) => {
    var template = document.createElement('template')
    template.innerHTML = listing
    var paths = Array.from(template.content.querySelectorAll('a[href]'), (a) => a.getAttribute('href'))
    // Chromium 目录页也可能通过 addRow 脚本生成文件列表，仅读取其中的字符串。
    for (var match of listing.matchAll(/<script>\s*addRow\(\s*"(?:[^"\\]|\\.)*",\s*("(?:[^"\\]|\\.)*"),\s*([01])\s*,/g)) {
      try {
        var path = JSON.parse(match[1])
        paths.push(match[2] === '1' && !path.endsWith('/') ? path + '/' : path)
      }
      catch (_) {}
    }
    var entries = new Map()
    for (var href of paths) {
      try {
        var url = new URL(href, directory)
        if (!url.href.startsWith(directory) || url.search || url.hash) continue
        var folder = url.pathname.endsWith('/')
        var name = decodeURIComponent(url.href.slice(directory.length).replace(/\/$/, ''))
        if (!name || /[\\/]/.test(name) || (!folder && !markdownPath.test(name))) continue
        entries.set(url.href, {href: url.href, name, folder})
      }
      catch (_) {}
    }
    var order = new Intl.Collator('zh-CN', {numeric: true})
    return Array.from(entries.values()).sort((a, b) => b.folder - a.folder || order.compare(a.name, b.name))
  }
  var current = new URL(location.href)
  var root = new URL('.', current).href
  var savedFolders = history.state?.markdownFolders
  var expanded = new Set(Array.isArray(savedFolders) ? savedFolders : [root])
  var folders = new Map()
  var loadFolder = async (directory) => {
    var request = {entries: folders.get(directory)?.entries}
    folders.set(directory, request)
    // 目录和当前文件共用带时间戳的本地读取，避免 Chromium 返回旧目录。
    var {body: listing} = await read({message: 'autoreload', location: directory})
    if (folders.get(directory) !== request) return
    request.entries = listing ? directoryEntries(listing, directory) : null
    m.redraw()
    // 只沿实际目录条目恢复已展开的分支，不直接请求历史记录里的路径。
    if (expanded.has(directory)) {
      for (var entry of request.entries || []) {
        if (entry.folder && expanded.has(entry.href)) loadFolder(entry.href)
      }
    }
    return {entries: request.entries, listing}
  }
  var toggle = (directory) => {
    if (!expanded.delete(directory)) {
      expanded.add(directory)
      if (directory === root) scan()
      else loadFolder(directory)
    }
    history.replaceState({...history.state, markdownFolders: Array.from(expanded)}, '')
  }
  var folderButton = (href, name) => m('button.markdown-nav-folder', {
    type: 'button', 'aria-expanded': String(expanded.has(href)), title: name, onclick: () => toggle(href)
  }, name)
  var revealCurrentFile = ({dom}) => {
    var pane = dom.closest('.markdown-nav-files')
    var top = dom.getBoundingClientRect().top - pane.getBoundingClientRect().top
    if (top + dom.offsetHeight > pane.clientHeight) pane.scrollTop += top - pane.clientHeight / 2
  }
  var tree = (directory) => {
    if (!expanded.has(directory)) return null
    var entries = folders.get(directory)?.entries
    if (!entries?.length) return m('.markdown-nav-status', entries === undefined ? '读取中…'
      : entries === null ? '目录读取失败' : '没有 Markdown 文档')
    return m('.markdown-nav-tree', entries.map(({href, name, folder}) => {
      if (folder) return m('div', {key: href}, [folderButton(href, name), tree(href)])
      var active = documentKey(new URL(href)) === documentKey(current)
      return m(active ? 'span.markdown-nav-file' : 'a.markdown-nav-file', {
        key: href, href: active ? undefined : href, title: name, 'aria-current': active ? 'page' : undefined,
        oncreate: active ? revealCurrentFile : undefined
      }, name)
    }))
  }
  var incoming = []
  var scannedListing = null
  var scan = async () => {
    if (current.protocol !== 'file:') return
    var result = await loadFolder(root)
    // Chromium 列表含文件大小和修改时间，未变化时免去重新解析每篇文档。
    if (!result || scannedListing === result.listing) return
    var {entries, listing} = result
    scannedListing = listing
    var files = (entries || []).filter(({folder, href}) =>
      !folder && documentKey(new URL(href)) !== documentKey(current)).map(({href}) => href)
    var matches = []
    // 分批读取，避免大目录同时发起大量文件请求。
    for (var i = 0; i < files.length; i += 8) {
      var batch = await Promise.all(files.slice(i, i + 8).map(async (href) => {
        var {links} = await read({message: 'markdownNavigationRead', url: href})
        var references = (links || []).filter((link) => {
          var target = fileUrl(link.href, href)
          return target && documentKey(target) === documentKey(current)
        })
        return references.length ? {
          href,
          title: fileName(new URL(href)),
          isChild: references.some((link) => isParentLink(link.label))
        } : null
      }))
      if (listing !== scannedListing) return
      matches.push(...batch.filter(Boolean))
    }
    incoming = matches
    m.redraw()
  }
  var outgoing = (html) => {
    var template = document.createElement('template')
    template.innerHTML = html
    var links = new Map()
    for (var link of template.content.querySelectorAll('a[href]')) {
      var url = fileUrl(link.getAttribute('href'), current)
      if (!url || documentKey(url) === documentKey(current)) continue
      // 同一文档只列一次；有正文深链时保留首个链接的章节。
      var key = documentKey(url)
      var isParent = isParentLink(link.textContent)
      if (!links.has(key) || (isParent && !links.get(key).isParent)) {
        links.set(key, {href: url.href, title: fileName(url), isParent})
      }
    }
    return Array.from(links.values())
  }
  var section = (title, children) => m('section.markdown-nav-section', [
    m('div.markdown-nav-label', title),
    children
  ])
  var linksSection = (title, links) => links.length ? section(title,
    links.map(({href, title}) => m('a.markdown-nav-link', {href, title}, title))) : null
  var levels = (links) => {
    var key = (link) => documentKey(new URL(link.href))
    var parents = new Map(links.filter((link) => link.isParent).map((link) => [key(link), link]))
    var children = new Map(links.filter((link) => !link.isParent).map((link) => [key(link), link]))
    // “返回”链接优先表达层级；其余单向链接按入链和出链补齐。
    for (var link of incoming) {
      var id = key(link)
      if (parents.has(id) || children.has(id)) continue
      var group = link.isChild ? children : parents
      group.set(id, link)
    }
    return {parents: Array.from(parents.values()), children: Array.from(children.values())}
  }
  var activeLink = null
  var frame = 0
  var updateChapter = () => {
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      var selected = null
      for (var link of document.querySelectorAll('#_toc .markdown-nav-chapters a[href^="#"]')) {
        var heading = document.getElementById(link.getAttribute('href').slice(1))
        if (!heading || heading.getBoundingClientRect().top > 24) continue
        selected = link
      }
      if (activeLink === selected) return
      activeLink?.removeAttribute('aria-current')
      selected?.setAttribute('aria-current', 'location')
      activeLink = selected
    })
  }
  window.addEventListener('scroll', updateChapter, {passive: true})
  return {
    scan,
    outgoing,
    updateChapter,
    view: (links, chapters) => {
      var {parents, children} = levels(links)
      return [
        current.protocol === 'file:' ? m('section.markdown-nav-section.markdown-nav-files', [
          folderButton(root, decodeURIComponent(root.split('/').at(-2)) || '/'),
          tree(root)
        ]) : null,
        linksSection('上一级', parents),
        linksSection('下一级', children),
        chapters ? section('本文章节', m('.markdown-nav-chapters', m.trust(chapters))) : null
      ]
    }
  }
})()
