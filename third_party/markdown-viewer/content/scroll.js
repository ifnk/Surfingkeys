
var scroll = (() => {
  function onload (done) {
    Promise.all([
      new Promise((resolve) => {
        var timeout = setInterval(() => {
          if (document.styleSheets.length) {
            clearInterval(timeout)
            resolve()
          }
        }, 0)
      }),
      new Promise((resolve) => {
        var images = Array.from(document.querySelectorAll('img'))
        if (!images.length) {
          resolve()
        }
        else {
          Promise.race([
            new Promise((resolve) => {
              var loaded = 0
              images.forEach((img) => {
                img.addEventListener('load', () => {
                  if (++loaded === images.length) {
                    resolve()
                  }
                }, {once: true})
              })
            }),
            new Promise((resolve) => setTimeout(resolve, 500))
          ]).then(resolve)
        }
      }),
      new Promise((resolve) => {
        var code = Array.from(document.querySelectorAll('code[class^=language-]'))
        if (!state.content.syntax || !code.length) {
          resolve()
        }
        else {
          setTimeout(() => resolve(), 40)
        }
      }),
      new Promise((resolve) => {
        var diagrams = Array.from(document.querySelectorAll('code.mermaid'))
        if (!state.content.mermaid || !diagrams.length) {
          resolve()
        }
        else {
          var timeout = setInterval(() => {
            var svg = Array.from(document.querySelectorAll('code.mermaid svg'))
            if (diagrams.length === svg.length || document.documentElement.dataset.markdownViewerMermaidStatus === 'error') {
              clearInterval(timeout)
              resolve()
            }
          }, 50)
        }
      }),
      new Promise((resolve) => {
        if (!state.content.mathjax) {
          resolve()
        }
        else {
          var timeout = setInterval(() => {
            if (mj.loaded) {
              clearInterval(timeout)
              resolve()
            }
          }, 50)
        }
      })
    ]).then(done)
  }
  function listen (container, done) {
    var listener = /html|body/i.test(container.nodeName) ? window : container
    var timeout = null
    listener.addEventListener('scroll', () => {
      clearTimeout(timeout)
      timeout = setTimeout(done, 100)
    })
  }
  function get (container, prefix, offset) {
    var key = prefix + location.origin + location.pathname
    if (offset) {
      container.scrollTop = offset
      return
    }
    try {
      container.scrollTop = parseInt(localStorage.getItem(key))
    }
    catch (err) {
      chrome.storage.local.get(key, (res) => {
        container.scrollTop = parseInt(res[key])
      })
    }
  }
  function set (container, prefix) {
    var key = prefix + location.origin + location.pathname
    listen(container, () => {
      try {
        localStorage.setItem(key, container.scrollTop)
      }
      catch (err) {
        chrome.storage.local.set({[key]: container.scrollTop})
      }
    })
  }
  var pending = null
  var restoring = false
  var readPosition = () => {
    var top = document.scrollingElement.scrollTop
    var headings = Array.from(document.querySelectorAll('#_html h1[id], #_html h2[id], #_html h3[id], #_html h4[id], #_html h5[id], #_html h6[id]'))
    var heading = headings.filter((item) => item.getBoundingClientRect().top <= 1).pop()
    return {top, id: heading ? heading.id : '', offset: heading ? -heading.getBoundingClientRect().top : 0}
  }
  var moveTo = (position) => {
    var container = document.scrollingElement
    var heading = position.id && document.getElementById(position.id)
    container.scrollTop = heading
      ? container.scrollTop + heading.getBoundingClientRect().top + position.offset
      : position.top
  }
  var hashTarget = (hash) => {
    try {
      return hash && document.getElementById(decodeURIComponent(hash.slice(1)))
    }
    catch (_) {
      return null
    }
  }
  // 滚动只更新当前记录。章节和搜索另外压入一条，与跨文件导航共享浏览器历史。
  var savePosition = (position, push = false) => {
    var hash = position.id ? '#' + encodeURIComponent(position.id) : ''
    var entry = {...history.state, markdownPosition: position}
    var url = location.pathname + location.search + hash
    if (push) history.pushState(entry, '', url)
    else history.replaceState(entry, '', url)
  }
  var recordJump = (from) => {
    var to = readPosition()
    if (Math.abs(from.top - to.top) < 2) return
    savePosition(from)
    savePosition(to, true)
  }
  var trackHistory = () => {
    history.scrollRestoration = 'manual'
    var searchStart = null
    document.addEventListener('surfingkeys:markdownJumpStart', () => { searchStart = readPosition() })
    document.addEventListener('surfingkeys:markdownJumpEnd', () => {
      if (searchStart) recordJump(searchStart)
      searchStart = null
    })
    document.addEventListener('surfingkeys:markdownJumpNavigate', (event) => {
      savePosition(readPosition())
      history.go(event.detail.forward ? 1 : -1)
    })
    window.addEventListener('popstate', () => {
      searchStart = null
      if (history.state?.markdownPosition) moveTo(history.state.markdownPosition)
    })
    document.addEventListener('click', (event) => {
      if (event.defaultPrevented || event.button || event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) return
      var link = event.target.closest('#_html a[href], #_toc a[href]')
      if (!link || link.target || link.hasAttribute('download')) return
      var from = readPosition()
      if (!link.getAttribute('href').startsWith('#')) {
        savePosition(from)
        return
      }
      var target = hashTarget(link.hash)
      if (!target) return
      // 阻止默认锚点导航重复增加一条历史记录。
      event.preventDefault()
      document.scrollingElement.scrollTop += target.getBoundingClientRect().top
      recordJump(from)
    }, true)
  }
  var listening = false
  var restore = (update) => {
    if ($('#_toc') && state.raw) $('#_toc').style.visibility = 'hidden'
    onload(() => {
      var container = document.scrollingElement
      var target = hashTarget(location.hash)

      if (update && pending) {
        moveTo(pending)
        pending = null
      }
      else if (!update && history.state?.markdownPosition) {
        moveTo(history.state.markdownPosition)
      }
      else if (!update && target) {
        container.scrollTop += target.getBoundingClientRect().top
      }
      else {
        get(container, 'md-')
      }

      if (state.content.toc) {
        setTimeout(() => get($('#_toc'), 'md-toc-'), 10)
      }

      if (!listening) {
        listening = true
        trackHistory()
        listen(container, () => {
          if (restoring) return
          var position = readPosition()
          var key = 'md-' + location.origin + location.pathname
          try {
            localStorage.setItem(key, position.top)
          }
          catch (err) {
            chrome.storage.local.set({[key]: position.top})
          }
          savePosition(position)
        })
        if (state.content.toc) {
          setTimeout(() => set($('#_toc'), 'md-toc-'), 10)
        }
      }

      if ($('#_html')) $('#_html').style.visibility = 'visible'
      if ($('#_toc') && !state.raw) $('#_toc').style.visibility = 'visible'
      restoring = false
      if (update) savePosition(readPosition())
    })
  }
  restore.capture = () => {
    pending = readPosition()
    restoring = true
  }
  return restore
})()
