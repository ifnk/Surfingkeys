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
  var read = (url) => new Promise((resolve) => {
    chrome.runtime.sendMessage({message: 'markdownNavigationRead', url}, (result) => {
      resolve(chrome.runtime.lastError ? {} : result || {})
    })
  })
  var directoryFiles = (listing, directory) => {
    var template = document.createElement('template')
    template.innerHTML = listing
    var paths = Array.from(template.content.querySelectorAll('a[href]'), (a) => a.getAttribute('href'))
    // Chromium 目录页也可能通过 addRow 脚本生成文件列表，仅读取其中的字符串。
    for (var match of listing.matchAll(/<script>\s*addRow\("(?:[^"\\]|\\.)*",\s*("(?:[^"\\]|\\.)*"),\s*0\s*,/g)) {
      try {
        paths.push(JSON.parse(match[1]))
      }
      catch (_) {}
    }
    return Array.from(new Set(paths.map((path) => fileUrl(path, directory))
      .filter((url) => url && url.href !== location.href && new URL('.', url).href === directory)
      .map((url) => url.href)))
  }
  var current = new URL(location.href)
  var incoming = []
  var scan = async () => {
    if (current.protocol !== 'file:') return
    var directory = new URL('.', current).href
    var {listing} = await read(directory)
    if (!listing) return
    var files = directoryFiles(listing, directory)
      .filter((href) => documentKey(new URL(href)) !== documentKey(current))
    var matches = []
    // 分批读取，避免大目录同时发起大量文件请求。
    for (var i = 0; i < files.length; i += 8) {
      var batch = await Promise.all(files.slice(i, i + 8).map(async (href) => {
        var {links} = await read(href)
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
        linksSection('上一级', parents),
        linksSection('下一级', children),
        chapters ? section('本文章节', m('.markdown-nav-chapters', m.trust(chapters))) : null
      ]
    }
  }
})()
