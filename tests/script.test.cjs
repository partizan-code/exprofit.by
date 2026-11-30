const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../script.js'), 'utf8');
const brokerPages = [
    {
        "slug": "oauth-broker",
        "title": "ExProfit OAuth Broker",
        "description": "ExProfit OAuth Broker — безопасное подключение Google-аккаунтов и предоставление доступа к Google Drive для согласованной бизнес-автоматизации."
    },
    {
        "slug": "privacy",
        "title": "Privacy Policy — ExProfit OAuth Broker",
        "description": "Политика конфиденциальности ExProfit OAuth Broker: данные Google, OAuth tokens, получатели данных, защита, хранение и запросы на удаление."
    },
    {
        "slug": "terms",
        "title": "Terms of Service — ExProfit OAuth Broker",
        "description": "Условия ExProfit OAuth Broker: подключение Google-аккаунта, разрешённое использование, защита приглашений и API credentials, отзыв доступа."
    }
];
const siteRoot = path.join(__dirname, '..');

function readPage(slug) {
    return fs.readFileSync(path.join(siteRoot, slug, 'index.html'), 'utf8');
}

for (const page of brokerPages) {
    test(`${page.slug} directory has public canonical SEO and the approved email contact`, () => {
        const html = readPage(page.slug);
        const url = `https://exprofit.by/${page.slug}/`;
        assert.match(html, /^<!DOCTYPE html>/);
        assert.match(html, /<html lang="ru">/);
        assert.equal(html.match(/<title>([^<]+)<\/title>/)[1], page.title);
        assert.equal(html.match(/name="description" content="([^"]+)"/)[1], page.description);
        assert.equal(html.match(/rel="canonical" href="([^"]+)"/)[1], url);
        assert.equal(html.match(/property="og:url" content="([^"]+)"/)[1], url);
        assert.equal(html.match(/property="og:title" content="([^"]+)"/)[1], page.title);
        assert.equal(html.match(/property="og:description" content="([^"]+)"/)[1], page.description);
        assert.doesNotMatch(html, /noindex|draft|черновик/i);
        assert.match(html, /href="mailto:andreykorobey@gmail\.com">andreykorobey@gmail\.com<\/a>/);
        assert.equal((html.match(/<h1\b/g) || []).length, 1);
        assert.match(html, /class="skip" href="#main"/);
        assert.match(html, /<main id="main">/);
        assert.match(html, new RegExp(`href="../${page.slug}/" aria-current="page"`));
        assert.match(html, /href="https:\/\/t\.me\/korobey"/);
    });
}

test('Broker navigation links all three pages and legal retention sections', () => {
    for (const { slug } of brokerPages) {
        const html = readPage(slug);
        for (const target of brokerPages) {
            assert.ok(html.includes(`href="../${target.slug}/"`), `${slug}: missing ${target.slug} link`);
        }
    }
    assert.ok(readPage('oauth-broker').includes('href="../privacy/#retention"'));
    assert.ok(readPage('terms').includes('href="../privacy/#retention"'));
});

test('new sitemap URLs, robots and explicit Tailwind sources are consistent', () => {
    const sitemap = fs.readFileSync(path.join(siteRoot, 'sitemap.xml'), 'utf8');
    const robots = fs.readFileSync(path.join(siteRoot, 'robots.txt'), 'utf8');
    const css = fs.readFileSync(path.join(siteRoot, 'src/input.css'), 'utf8');
    assert.equal([...sitemap.matchAll(/<loc>/g)].length, 5, 'sitemap must contain exactly five URLs');
    for (const slug of ['', 'crm-automation', ...brokerPages.map(page => page.slug)]) {
        const url = `https://exprofit.by/${slug ? slug + '/' : ''}`;
        assert.equal(sitemap.split(`<loc>${url}</loc>`).length - 1, 1, url);
    }
    assert.match(robots, /Sitemap: https:\/\/exprofit\.by\/sitemap\.xml/);
    assert.match(robots, /Allow: \//);
    assert.doesNotMatch(robots, /Disallow:\s*\/(?:\s|$)/);
    for (const { slug } of brokerPages) assert.ok(css.includes(`@source "../${slug}/index.html";`));
});

test('all new page links, fragments and resource paths resolve locally', () => {
    for (const { slug } of brokerPages) {
        const html = readPage(slug);
        const pageURL = new URL(`https://exprofit.by/${slug}/`);
        const stylesheet = html.match(/rel="stylesheet" href="([^"]+)"/)[1];
        assert.equal(new URL(stylesheet, pageURL).pathname, '/exprofit.css');
        const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
        assert.equal(ids.length, new Set(ids).size, `${slug}: duplicate id`);
        for (const [, value] of html.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
            const url = new URL(value, pageURL);
            if (url.protocol === 'data:') {
                assert.ok(value.startsWith('data:image/svg+xml,'), 'only the inline brand favicon is allowed');
                continue;
            }
            if (url.protocol === 'mailto:') {
                assert.equal(url.href, 'mailto:andreykorobey@gmail.com');
                continue;
            }
            assert.equal(url.protocol, 'https:');
            if (url.origin !== pageURL.origin) continue;
            const file = path.join(siteRoot, url.pathname, url.pathname.endsWith('/') ? 'index.html' : '');
            assert.ok(fs.existsSync(file) && fs.statSync(file).isFile(), `${slug}: missing local target ${url.pathname}`);
            if (url.hash) {
                const target = fs.readFileSync(file, 'utf8');
                assert.ok(target.includes(`id="${decodeURIComponent(url.hash.slice(1))}"`), `${slug}: missing fragment`);
            }
        }
        for (const [, label] of html.matchAll(/aria-labelledby="([^"]+)"/g)) {
            for (const id of label.split(/\s+/)) assert.ok(ids.includes(id), `${slug}: missing accessible label`);
        }
    }
});

test('OAuth information pages do not load scripts, trackers or remote resources', () => {
    for (const { slug } of brokerPages) {
        const html = readPage(slug);
        assert.doesNotMatch(html, /<(?:script|iframe|object|embed|form|img)\b/i);
        assert.doesNotMatch(html, /http-equiv\s*=\s*["']?refresh\b/i);
        assert.doesNotMatch(html, /\bon\w+\s*=/i);
        assert.doesNotMatch(html, /(?:mc\.yandex\.ru|script\.google(?:usercontent)?\.com|sendUTMToTelegram|<style\b|@import)/i);
        assert.doesNotMatch(html, /rel="(?:preconnect|dns-prefetch|prefetch|prerender|modulepreload)"/i);
        assert.match(html, /name="referrer" content="no-referrer"/);
        for (const tag of html.matchAll(/<(?:link|source|video|audio)\b[^>]*>/gi)) {
            if (tag[0].includes('rel="canonical"')) continue;
            const href = tag[0].match(/(?:href|src)="([^"]+)"/)?.[1];
            assert.ok(href && (href.startsWith('../exprofit.css?') || href.startsWith('data:image/svg+xml,')), 'unexpected resource');
        }
    }
});

test('public policies disclose Google data use, metadata sharing and deletion limits without stale Notice status', () => {
    const privacy = readPage('privacy');
    assert.match(privacy, /id="limited-use"/);
    assert.match(privacy, /https:\/\/developers\.google\.com\/terms\/api-services-user-data-policy/);
    for (const text of ['Google subject ID', 'refresh token', 'access token', 'Cloudflare Tunnel', 'Google Apps Script', 'Webvisor', 'clickmap', 'Fernet', 'mTLS', 'Access JWT', 'Полные секреты API keys не сохраняются в открытом виде', 'явное согласие пользователя на конкретный просмотр', 'Полностью автоматического интерфейса удаления всех данных нет']) {
        assert.ok(privacy.includes(text), `missing disclosure: ${text}`);
    }
    assert.match(privacy, /Отдельные разрешённые методы API также возвращают email/);
    assert.match(privacy, /не проксирует содержимое файлов через собственный API/);
    for (const slug of ['oauth-broker', 'privacy']) {
        const html = readPage(slug);
        assert.doesNotMatch(html, /ещё не развёрнута|Commit Privacy Notice|d84409a/i);
    }
    assert.match(readPage('terms'), /Редакция: <time datetime="2026-11-30">/);
});

test('Broker explains its purpose and file access limits, with visible legal links and consistent use restrictions', () => {
    const broker = readPage('oauth-broker');
    assert.match(broker, /<h1[^>]*>ExProfit OAuth Broker<\/h1>/);
    assert.match(broker, /Безопасное подключение Google Drive для бизнес-автоматизации/);
    assert.match(broker, /не предоставляет автоматический доступ ко всему Google Drive пользователя/);
    assert.match(broker, /не является облачным хранилищем файлов, самостоятельным Google Drive-клиентом или продуктом Google/);
    assert.match(broker, /не предоставляет функций генерации или редактирования изображений/);
    const hero = broker.match(/<section class="hero wrap"[\s\S]*?<\/section>/)[0];
    assert.ok(hero.includes('href="https://exprofit.by/privacy/">Privacy Policy</a>'));
    assert.ok(hero.includes('href="https://exprofit.by/terms/">Terms of Service</a>'));
    for (const { slug } of brokerPages) {
        const html = readPage(slug);
        assert.doesNotMatch(html, /Exprofit OAuth Broker|Google Drive Demo/);
        assert.match(html, /обучения моделей искусственного интеллекта/);
        assert.match(html, /рекламных аудиторий/);
    }
    assert.match(readPage('terms'), /создания или распространения несанкционированных интимных изображений/);
    assert.match(readPage('terms'), /Эти ограничения распространяются на прикладные приложения, использующие ExProfit OAuth Broker/);
});

test('retention and cross-border disclosures preserve the implementation limits', () => {
    const privacy = readPage('privacy');
    const retention = privacy.match(/<section[^>]+id="retention"[\s\S]*?<\/section>/)[0];
    const crossBorder = privacy.match(/<section[^>]+id="cross-border"[\s\S]*?<\/section>/)[0];
    for (const fact of [
        'OAuth credentials хранятся до прекращения подключения или удаления оператором',
        'истёкшие и завершённые временные OAuth-сессии',
        'старше 30 дней', '10 000 записей',
        'не распространяются на всю базу, бизнес-аудит, журналы инфраструктуры и резервные копии',
        'Общий фиксированный срок хранения всех пользовательских данных не установлен',
        'Полностью автоматического удаления всех пользовательских данных нет',
        'запросы на удаление обрабатываются оператором вручную',
        'Резервные копии могут содержать данные, существовавшие на момент создания копии'
    ]) assert.ok(retention.includes(fact), `missing retention disclosure: ${fact}`);
    assert.match(crossBorder, /Google OAuth и Google Drive.*за пределами Беларуси/);
    assert.match(crossBorder, /Cloudflare использует глобальную инфраструктуру/);
    assert.match(crossBorder, /хостинг сайта и инфраструктура Broker.*трансграничную обработку/);
    assert.match(crossBorder, /Точная география обработки.*не подтверждена/);
});

test('public pages contain no recognized credential values, unapproved contacts or account identifiers', () => {
    // Heuristics supplement manual inspection; this is not a proof of absence of all PII.
    const patterns = [
        /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
        /\b(?:ya29\.[A-Za-z0-9_-]+|1\/\/[A-Za-z0-9_-]{20,}|AIza[A-Za-z0-9_-]{30,}|(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]{20,})/,
        /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/,
        /\b[A-Fa-f0-9]{16}\.[A-Za-z0-9_-]{43}\b/,
        /(?:client_secret|api_key|refresh_token|access_token)\s*["']?\s*[:=]\s*["'][^"']{12,}["']/i,
        /\/(?:connect\/[A-Za-z0-9_-]{43}|api\/v1\/connections\/[a-f0-9]{32})\b/,
        /\b\d{18,24}\b/,
        /(?:\/Users\/|[A-Z]:\\Users\\|oauth-api\.exprofit\.by|github\.com\/partizan-code\/oauth-broker)/,
        /(?:href|src)="[^"]*[?&](?:code|state|token|api_key|client_secret)=/i
    ];
    for (const { slug } of brokerPages) {
        const html = readPage(slug);
        for (const pattern of patterns) assert.equal(pattern.test(html), false, `${slug}: possible secret or private data; inspect locally`);
        const emails = [...html.matchAll(/\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g)].map(match => match[0]);
        assert.ok(emails.length > 0 && emails.every(email => email === 'andreykorobey@gmail.com'), 'unexpected email contact');
        const telegram = [...html.matchAll(/https:\/\/t\.me\/([^"\s<]+)/g)].map(match => match[1]);
        assert.ok(telegram.every(name => name === 'korobey'), 'unexpected Telegram contact');
    }
});

function link(href) {
    return {
        href,
        getAttribute() { return this.href; },
        setAttribute(name, value) { assert.equal(name, 'href'); this.href = value; }
    };
}

function setup(search = '', fetch = async () => ({}), links = [], pathname = '/') {
    const listeners = {};
    const context = vm.createContext({
        URL, URLSearchParams, fetch,
        window: { location: new URL(`https://exprofit.test${pathname}${search}`) },
        document: {
            addEventListener(name, handler) { listeners[name] = handler; },
            querySelectorAll() { return links; }
        }
    });
    vm.runInContext(source, context);
    return { context, listeners };
}

test('only five UTM keys are retained; Unicode, empty values and duplicates are handled', () => {
    const { context } = setup();
    const params = context.getUTMParams('?utm_source=telegram&utm_source=other&utm_medium=&utm_campaign=Привет&utm_term=a%26b&utm_content=hero&token=private&gclid=123');
    assert.deepEqual([...params], [
        ['utm_source', 'telegram'], ['utm_medium', ''], ['utm_campaign', 'Привет'],
        ['utm_term', 'a&b'], ['utm_content', 'hero']
    ]);
});

test('internal navigation keeps destination query/hash and copies only UTM', () => {
    const { context } = setup('?utm_source=telegram&utm_campaign=новое&token=private');
    const target = link('/?view=cases&utm_source=own#portfolio');
    context.preserveUTM(target);
    const result = new URL(target.href);
    assert.equal(result.hash, '#portfolio');
    assert.equal(result.searchParams.get('view'), 'cases');
    assert.equal(result.searchParams.get('utm_source'), 'own');
    assert.equal(result.searchParams.get('utm_campaign'), 'новое');
    assert.equal(result.searchParams.has('token'), false);
    context.preserveUTM(target);
    assert.equal(new URL(target.href).searchParams.getAll('utm_campaign').length, 1);
});

test('relative, query-only and absolute same-origin links preserve UTM', () => {
    const { context } = setup('?utm_source=telegram');
    for (const href of ['index.html#portfolio', '?view=cases#portfolio', 'https://exprofit.test/#portfolio']) {
        const target = link(href);
        context.preserveUTM(target);
        assert.equal(new URL(target.href).searchParams.get('utm_source'), 'telegram');
    }
});

test('home and nested CRM landing links preserve five UTM keys on a round trip', () => {
    const home = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
    const landing = fs.readFileSync(path.join(__dirname, '../crm-automation/index.html'), 'utf8');
    const target = link(home.match(/href="([^"]*crm-automation[^"]*)"/)[1]);
    const query = '?utm_source=local&utm_medium=&utm_campaign=Беларусь&utm_term=a%26b&utm_content=crm&secret=excluded';
    setup(query).context.preserveUTM(target);
    const landingURL = new URL(target.href);
    assert.equal(landingURL.pathname, '/crm-automation/');
    assert.equal(landingURL.searchParams.has('secret'), false);
    for (const [key, value] of new URLSearchParams(query)) {
        if (key !== 'secret') assert.equal(landingURL.searchParams.get(key), value);
    }

    const brand = link(landing.match(/class="brand" href="([^"]+)"/)[1]);
    const { context } = setup(landingURL.search, undefined, [], landingURL.pathname);
    context.preserveUTM(brand);
    assert.equal(new URL(brand.href).pathname, '/');
    assert.equal(new URL(brand.href).search, landingURL.search);
    const destination = link('../?utm_source=own&view=cases#portfolio');
    context.preserveUTM(destination);
    const result = new URL(destination.href);
    assert.equal(result.pathname, '/');
    assert.equal(result.searchParams.get('utm_source'), 'own');
    assert.equal(result.searchParams.getAll('utm_campaign').length, 1);
    assert.equal(result.hash, '#portfolio');
    assert.equal(result.searchParams.get('view'), 'cases');
});

test('CRM directory URL maps to its HTML with working assets, neutral SEO and hero copy', () => {
    const pageURL = new URL('https://exprofit.by/crm-automation/');
    const html = fs.readFileSync(path.join(__dirname, '..', pageURL.pathname, 'index.html'), 'utf8');
    const cssURL = new URL(html.match(/rel="stylesheet" href="([^"]+)"/)[1], pageURL);
    const scriptURL = new URL(html.match(/<script src="([^"]+)"/)[1], pageURL);
    assert.equal(cssURL.pathname, '/exprofit.css');
    assert.equal(scriptURL.pathname, '/script.js');
    for (const asset of [cssURL, scriptURL]) {
        assert.ok(fs.statSync(path.join(__dirname, '..', asset.pathname)).isFile());
    }
    assert.equal(html.match(/rel="canonical" href="([^"]+)"/)[1], pageURL.href);
    assert.equal(html.match(/property="og:url" content="([^"]+)"/)[1], pageURL.href);
    const title = 'Автоматизация CRM и интеграции на Python';
    const description = 'Связываю CRM с внешними сервисами на Python: обмен данными, выгрузки и уведомления для бизнеса. Обсудите задачу с Андреем в Telegram.';
    assert.equal(html.match(/<title>([^<]+)<\/title>/)[1], title);
    assert.equal(html.match(/property="og:title" content="([^"]+)"/)[1], title);
    assert.equal(html.match(/name="description" content="([^"]+)"/)[1], description);
    assert.equal(html.match(/property="og:description" content="([^"]+)"/)[1], description);
    assert.equal(html.match(/name="twitter:card" content="([^"]+)"/)[1], 'summary_large_image');
    assert.equal(html.match(/name="twitter:title" content="([^"]+)"/)[1], title);
    assert.equal(html.match(/name="twitter:description" content="([^"]+)"/)[1], description);
    const imageURL = 'https://exprofit.by/assets/images/crm-automation-og.png';
    assert.equal(html.match(/property="og:image" content="([^"]+)"/)[1], imageURL);
    assert.equal(html.match(/name="twitter:image" content="([^"]+)"/)[1], imageURL);
    assert.equal(html.match(/property="og:image:type" content="([^"]+)"/)[1], 'image/png');
    assert.equal(html.match(/property="og:image:width" content="([^"]+)"/)[1], '1732');
    assert.equal(html.match(/property="og:image:height" content="([^"]+)"/)[1], '908');
    const imageAlt = html.match(/property="og:image:alt" content="([^"]+)"/)[1];
    assert.ok(imageAlt.includes('Андрея Коробейникова'));
    assert.equal(html.match(/name="twitter:image:alt" content="([^"]+)"/)[1], imageAlt);
    assert.ok(fs.statSync(path.join(__dirname, '..', new URL(imageURL).pathname)).isFile());
    const home = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
    const about = home.match(/<section[^>]+id="about"[^>]*>[\s\S]*?<\/section>/)[0];
    const photo = about.match(/<img class="author-photo"[^>]+>/)[0];
    const photoURL = new URL(photo.match(/src="([^"]+)"/)[1], 'https://exprofit.by/');
    assert.equal(photoURL.pathname, '/assets/images/andrey-korobeynikov.webp');
    assert.match(photo, /alt="Андрей Коробейников"/);
    assert.match(photo, /width="384" height="384"/);
    assert.ok(fs.statSync(path.join(__dirname, '..', photoURL.pathname)).isFile());
    assert.equal(home.match(/<img class="author-photo"/g).length, 1);
    assert.doesNotMatch(home.match(/<section class="hero wrap"[^>]*>[\s\S]*?<\/section>/)[0], /<img\b/);
    assert.doesNotMatch(html, /<img[^>]+andrey-korobeynikov\.webp/);
    const hero = html.match(/<section class="hero wrap"[^>]*>[\s\S]*?<\/section>/)[0];
    assert.equal(hero.match(/<p class="name">([^<]+)<\/p>/)[1], 'Андрей Коробейников · Python-разработка для бизнеса');
    assert.doesNotMatch(hero, /беларус|belarus/i);
    const sitemap = fs.readFileSync(path.join(__dirname, '../sitemap.xml'), 'utf8');
    assert.ok(sitemap.includes(`<loc>${pageURL.href}</loc>`));
    assert.equal(sitemap.includes('/crm-automation.html'), false);
});

test('fragments and external links are left to native browser navigation', () => {
    const { context } = setup('?utm_source=telegram&token=private');
    for (const href of ['#portfolio', '#', '', '//other.test/', 'https://t.me/korobey', 'mailto:example@example.test', 'tel:+123']) {
        const target = link(href);
        context.preserveUTM(target);
        assert.equal(target.href, href);
    }
});

test('hrefs are prepared before activation and clicks are never cancelled', () => {
    const home = link('/');
    const anchor = link('#portfolio');
    const { listeners } = setup('?utm_source=telegram&secret=private', undefined, [home, anchor]);
    listeners.DOMContentLoaded();
    assert.equal(home.href, 'https://exprofit.test/?utm_source=telegram');
    const event = {
        target: { closest() { return anchor; } },
        preventDefault() { assert.fail('native navigation must not be cancelled'); }
    };
    listeners.click(event);
    assert.equal(anchor.href, '#portfolio');
    listeners.click({ target: { closest() { return null; } } });
});

test('analytics preserves payload fields but strips unrelated query data from url', async () => {
    const requests = [];
    const { context } = setup('?utm_source=telegram&utm_campaign=Привет&secret=private#portfolio', async (...args) => { requests.push(args); });
    await context.sendUTMToTelegram('Обсудить проект');
    assert.equal(requests.length, 1);
    const [endpoint, options] = requests[0];
    assert.equal(new URL(endpoint).origin, 'https://script.google.com');
    assert.equal(options.method, 'POST');
    assert.equal(options.keepalive, true);
    assert.deepEqual(JSON.parse(options.body), {
        button: 'Обсудить проект',
        url: 'https://exprofit.test/?utm_source=telegram&utm_campaign=%D0%9F%D1%80%D0%B8%D0%B2%D0%B5%D1%82#portfolio',
        utm_source: 'telegram', utm_medium: null, utm_campaign: 'Привет', utm_term: null, utm_content: null
    });
});

test('analytics failures and unavailable fetch never escape the handler', async () => {
    for (const fetch of [async () => { throw new Error('offline'); }, () => { throw new Error('blocked'); }, null]) {
        const { context } = setup('', fetch);
        await assert.doesNotReject(context.sendUTMToTelegram('Написать в Телеграмм'));
    }
});

test('analytics keeps the nested landing pathname, allowed UTM and hash', async () => {
    const requests = [];
    const { context } = setup('?utm_source=local&secret=excluded#contact', async (...args) => {
        requests.push(args);
    }, [], '/crm-automation/');
    await context.sendUTMToTelegram('Обсудить проект');
    assert.equal(requests.length, 1);
    const payload = JSON.parse(requests[0][1].body);
    assert.equal(payload.url, 'https://exprofit.test/crm-automation/?utm_source=local#contact');
    assert.equal(payload.utm_source, 'local');
});
