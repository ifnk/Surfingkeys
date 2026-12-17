const MARKDOWN_PATH = /\.(?:markdown|mdown|mkdn|md|mkd|mdwn|mdtxt|mdtext|text)$/i;

const VIEWER_CONFIG = {
    theme: 'github',
    raw: false,
    themes: {width: 'full'},
    compiler: 'markdown-it',
    content: {
        autoreload: true,
        emoji: true,
        mathjax: true,
        mermaid: true,
        syntax: true,
        toc: true,
    },
    custom: {theme: '', color: 'auto'},
    icon: 'default',
};

const VIEWER_SCRIPTS = [
    'vendor/mithril.min.js',
    'vendor/prism.min.js',
    'vendor/prism-autoloader.min.js',
    'content/prism.js',
    'content/emoji.js',
    'vendor/mermaid.min.js',
    'vendor/panzoom.min.js',
    'content/mermaid.js',
    'content/mathjax.js',
    'vendor/mathjax/tex-mml-chtml.js',
    'content/navigation.js',
    'content/index.js',
    'content/scroll.js',
    'content/autoreload.js',
];

const isMarkdownUrl = (url) => {
    if (!url) return false;
    try {
        const parsed = new URL(url);
        return ['file:', 'http:', 'https:'].includes(parsed.protocol)
            && MARKDOWN_PATH.test(decodeURIComponent(parsed.pathname));
    } catch (_) {
        return false;
    }
};

const injectMarkdownViewer = async (tabId) => {
    const [{result: canInject}] = await chrome.scripting.executeScript({
        target: {tabId},
        func: (config) => {
            const pre = document.querySelector('body > pre');
            if (!pre || document.documentElement.dataset.surfingkeysMarkdownViewer) return false;
            document.documentElement.dataset.surfingkeysMarkdownViewer = 'loading';
            pre.style.visibility = 'hidden';
            globalThis.args = config;
            return true;
        },
        args: [VIEWER_CONFIG],
    });
    if (!canInject) return;
    await chrome.scripting.insertCSS({
        target: {tabId},
        files: ['content/index.css', 'content/themes.css'],
    });
    await chrome.scripting.executeScript({
        target: {tabId},
        files: VIEWER_SCRIPTS,
    });
    await chrome.scripting.executeScript({
        target: {tabId},
        func: () => {
            document.documentElement.dataset.surfingkeysMarkdownViewer = 'ready';
            document.dispatchEvent(new CustomEvent('surfingkeys:ensureFrontEnd'));
            document.dispatchEvent(new CustomEvent('surfingkeys:markdownViewerReady'));
        },
    });
};

const startMarkdownViewer = () => {
    importScripts(
        chrome.runtime.getURL('vendor/markdown-it.min.js'),
        chrome.runtime.getURL('background/compilers/markdown-it.js'),
        chrome.runtime.getURL('background/mathjax.js'),
    );
    const compilerState = {'markdown-it': globalThis.md.compilers['markdown-it'].defaults};
    const compiler = globalThis.md.compilers['markdown-it']({storage: {state: compilerState}});
    const linkParser = globalThis.mdit.mdit(compilerState['markdown-it']);

    chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
        if (changeInfo.status !== 'complete' || !isMarkdownUrl(tab.url)) return;
        injectMarkdownViewer(tabId).catch((error) => {
            console.error('[Surfingkeys Markdown Viewer]', error);
        });
    });

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.message === 'markdown') {
            let source = request.markdown;
            const math = globalThis.md.mathjax()();
            source = math.tokenize(source);
            sendResponse({message: 'html', html: math.detokenize(compiler.compile(source))});
        } else if (request.message === 'markdownNavigationRead') {
            if (!isMarkdownUrl(sender.url) || !sender.url.startsWith('file:')) return false;
            const directory = new URL('.', sender.url).href;
            let target;
            try {
                target = new URL(request.url, directory);
            } catch (_) {
                return false;
            }
            if (!isMarkdownUrl(target.href) || new URL('.', target).href !== directory) return false;
            fetch(target.href, {cache: 'no-store'})
                .then((response) => {
                    if (!response.ok) throw new Error(String(response.status));
                    return response.text();
                })
                .then((body) => {
                    const links = linkParser.parse(body, {}).flatMap(({children}) => {
                        const result = [];
                        let link = null;
                        for (const token of children || []) {
                            if (token.type === 'link_open') {
                                link = {href: token.attrGet('href'), label: ''};
                            } else if (token.type === 'link_close' && link) {
                                result.push(link);
                                link = null;
                            } else if (link) {
                                link.label += token.content;
                            }
                        }
                        return result;
                    });
                    sendResponse({links});
                })
                .catch(() => sendResponse({}));
            return true;
        } else if (request.message === 'autoreload') {
            if (!isMarkdownUrl(sender.url) || !sender.url.startsWith('file:')) return false;
            const directory = new URL('.', sender.url).href;
            let target;
            try {
                target = new URL(request.location);
            } catch (_) {
                return false;
            }
            // 本地刷新只读当前文档或其所在目录树的列表，不按正文链接读取任意路径。
            const isDirectory = target.href.startsWith(directory) && target.href.endsWith('/')
                && !target.search && !target.hash && !/%(?:2f|5c|00)/i.test(target.pathname);
            if (!isDirectory && target.href !== sender.url.split('#')[0]) return false;
            target.searchParams.set('preventCache', Date.now());
            fetch(target.href)
                .then((response) => response.text())
                .then((body) => sendResponse({body}))
                .catch((error) => sendResponse({err: String(error)}));
            return true;
        } else if (request.message === 'prism' || request.message === 'mathjax') {
            const path = request.message === 'prism'
                ? `vendor/prism/prism-${request.language}.min.js`
                : `vendor/mathjax/extensions/${request.extension}.js`;
            chrome.scripting.executeScript({target: {tabId: sender.tab.id}, files: [path]})
                .then(() => sendResponse({ok: true}))
                .catch((error) => sendResponse({err: String(error)}));
            return true;
        }
        return false;
    });
};

export default startMarkdownViewer;
