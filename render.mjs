import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createHash } from 'node:crypto';

const root = path.dirname(fileURLToPath(import.meta.url));
const content = JSON.parse(await readFile(path.join(root, 'site-content.json'), 'utf8'));
const output = path.join(root, 'dist');
const lectureMaterials = content.lectureMaterials.filter(item => !item.hidden);
// Remove previously generated pages for temporarily hidden collections.
for (const item of content.lectureMaterials.filter(item => item.hidden)) {
  await rm(path.join(output, item.id, 'index.html'), { force: true });
}
// Every page and its assets use one stable revision, so cached HTML and CSS
// from different deployments cannot be mixed during internal navigation.
const revisionSources = await Promise.all([
  readFile(fileURLToPath(import.meta.url)),
  readFile(path.join(output, 'assets/site.css')),
  readFile(path.join(output, 'assets/site.js')),
]);
const revisionHash = createHash('sha256').update(JSON.stringify(content));
for (const source of revisionSources) revisionHash.update('\0').update(source);
const revision = revisionHash.digest('hex').slice(0, 12);
const pageHref = (prefix, page = 'index.html') => `${prefix}${page}?v=${revision}`;
const escape = (value = '') => String(value).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dateLabel = value => new Intl.DateTimeFormat('en-US', {month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(value + 'T12:00:00Z'));
const favicon = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%231a3144'/%3E%3Cpath d='M7 25h6v-6h6v-6h6V7' fill='none' stroke='%23f5f3ee' stroke-width='3'/%3E%3C/svg%3E";

function dropdown(label, id, items, page, prefix) {
  const isCurrent = items.some(item => item.id === page);
  return `<details class="nav-dropdown${isCurrent ? ' has-current-page' : ''}" data-nav-dropdown>
    <summary class="nav-trigger" aria-controls="${id}-menu">${escape(label)}<span class="nav-chevron" aria-hidden="true"></span></summary>
    <div class="nav-menu-wrap"><ul class="nav-menu" id="${id}-menu" aria-label="${escape(label)}">${items.map(item => `<li><a href="${escape(pageHref(prefix, `${item.id}/index.html`))}"${item.id === page ? ' aria-current="page"' : ''}><span>${escape(item.title)}</span><span class="nav-item-arrow" aria-hidden="true">→</span></a></li>`).join('')}</ul></div>
  </details>`;
}

function header(page, prefix) {
  const quotation = `<span>${escape(content.quote)}</span><span class="attribution">${escape(content.attribution)}</span>`;
  return `<a class="skip-link" href="#main">Skip to content</a>
  <header class="masthead"><a class="quote" href="${pageHref(prefix)}" aria-label="Return to homepage">${quotation}</a></header>
  <nav class="navigation" aria-label="Main navigation"><div class="nav-inner">
    <a class="nav-top-link nav-home" href="${pageHref(prefix)}"${page === 'home' ? ' aria-current="page"' : ''}>Homepage</a>
    ${dropdown('Seminars', 'seminars', content.seminars, page, prefix)}
    ${dropdown('Lecture Materials', 'lecture-materials', lectureMaterials, page, prefix)}
    <a class="nav-top-link nav-more" href="${pageHref(prefix, 'about/index.html')}"${page === 'about' ? ' aria-current="page"' : ''}>More Information</a>
  </div></nav>`;
}

function hero(title, cover, prefix, author = '') {
  return `<section class="hero${author ? '' : ' topic-hero'}" aria-labelledby="page-title">
    <img class="hero-image" src="${prefix}assets/images/${escape(cover.file)}" alt="${escape(cover.alt)}" style="object-position:${escape(cover.position)}" fetchpriority="high" width="2000" height="1333">
    <div class="hero-soften" aria-hidden="true"></div>
    <div class="hero-caption"><h1 id="page-title">${escape(title)}</h1>${author ? `<p class="hero-author">${escape(author)}</p>` : ''}</div>
  </section>`;
}

function section(id, title, inner) {
  return `<section class="content-section" aria-labelledby="${id}"><h2 class="section-heading" id="${id}"><span class="section-title-text">${escape(title)}</span></h2>${inner}</section>`;
}

function paragraphs(items, emphasis = '') {
  return (Array.isArray(items) ? items : [items]).filter(Boolean).map(text => `<p>${emphasis && text.startsWith(emphasis) ? `<strong>${escape(emphasis)}</strong>${escape(text.slice(emphasis.length))}` : escape(text)}</p>`).join('');
}

function disclosure(id, title, inner, bodyClass = '') {
  return `<section class="content-section" aria-labelledby="${id}"><details class="section-disclosure" data-accordion>
    <summary class="section-summary"><h2 class="section-heading" id="${id}"><span class="section-title-text">${escape(title)}</span><span class="disclosure-toggle" aria-hidden="true"></span></h2></summary>
    <div class="disclosure-body ${bodyClass}" data-accordion-body>${inner}</div>
  </details></section>`;
}

function seminarInformation(seminar) {
  if (seminar.participants) {
    return `<p class="textbook-note"><strong>Textbook Used:</strong><span class="textbook-list">${seminar.textbooks.map(book => `<span>${escape(book)}</span>`).join('')}</span></p>
    <div class="participants-note"><p><strong>Participants:</strong></p><p class="participant-list">${seminar.participants.map(escape).join(', ')}</p></div>`;
  }
  return `<p class="textbook-note"><strong>Textbook Used:</strong><span>${escape(seminar.textbook)}</span></p>
    <div class="participants-note"><p><strong>Participants:</strong></p><div class="participant-note"><strong>Mentor:</strong><span class="participant-name">${escape(seminar.mentor.name)}</span></div><div class="participant-note"><strong>Student:</strong><span class="participant-name">${escape(seminar.student.name)}</span></div></div>`;
}

function entry(item, prefix) {
  return `<details class="seminar-entry" id="${escape(item.id)}" data-accordion>
    <summary><span class="entry-line"><time datetime="${escape(item.date)}">${dateLabel(item.date)},</time> <strong>${escape(item.speaker)}</strong><span class="entry-comma">,</span> <span class="talk-title">${escape(item.title)}</span></span><span class="entry-toggle" aria-hidden="true"></span></summary>
    <div class="entry-body" data-accordion-body><ul><li><p>${escape(item.abstract)}</p></li><li class="pdf-link"><a href="${prefix}assets/notes/${escape(item.pdf)}" target="_blank" rel="noopener">${escape(item.pdfLabel || 'Lecture notes (PDF)')}</a>${item.showDownload === false ? '' : `<span class="pdf-divider" aria-hidden="true">·</span><a class="download-link" href="${prefix}assets/notes/${escape(item.pdf)}" download>Download</a>`}</li>${item.discussionPdf ? `<li class="discussion-link">Further complement from discussion <a href="${prefix}assets/notes/${escape(item.discussionPdf)}" target="_blank" rel="noopener" aria-label="Further complement from discussion (PDF)">PDF</a></li>` : ''}${item.handwritingPdf ? `<li class="discussion-link">Original Handwriting Version <a href="${prefix}assets/notes/${escape(item.handwritingPdf)}" target="_blank" rel="noopener" aria-label="Original Handwriting Version (PDF)">PDF</a></li>` : ''}</ul></div>
  </details>`;
}

function history(items, prefix) {
  return section('history-title', 'History & Progress', items.length
    ? `<div class="entries">${items.map(item => entry(item, prefix)).join('')}</div>`
    : '<div class="blank-space history-blank" aria-hidden="true"></div>');
}

function layout(page, title, prefix, body) {
  const canonicalUrl = new URL(page === 'home' ? '' : `${page}/`, content.siteUrl).href;
  return `<!doctype html>
<html lang="en"><head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="${escape(page === 'home' ? content.title + ' — mathematical reading and notes by ' + content.author + '.' : title + ' | ' + content.title)}">
  <meta name="author" content="${escape(content.author)}">
  <meta name="site-build" content="${revision}">
  <link rel="canonical" href="${escape(canonicalUrl)}">
  <meta name="theme-color" content="#193247">
  <title>${escape(page === 'home' ? content.title : title + ' — ' + content.title)}</title>
  <link rel="icon" type="image/svg+xml" href="${favicon}">
  <link rel="preload" as="font" type="font/ttf" href="${prefix}assets/fonts/pinyon-script.ttf" crossorigin>
  <link rel="stylesheet" href="${prefix}assets/site.css?v=${revision}">
</head><body data-page="${page}">
  ${header(page, prefix)}
  <main id="main" class="page-shell">${body}</main>
  <footer class="footer"><a class="site-name" href="${pageHref(prefix)}">${escape(content.title)}</a><span>© ${content.copyrightYear} ${escape(content.author)}. All rights reserved.</span></footer>
  <script src="${prefix}assets/site.js?v=${revision}" defer></script>
</body></html>\n`;
}

await mkdir(output, {recursive:true});
const collections = [...content.seminars, ...lectureMaterials];
const recent = collections.flatMap(collection => collection.entries.filter(item => !item.sample && (!content.recentUpdateIds || content.recentUpdateIds.includes(item.id))).map(item => ({...item, seminar:collection.id}))).sort((a,b) => b.date.localeCompare(a.date)).slice(0,8);
const updateContent = recent.length ? `<ul class="updates-list">${recent.map(item => `<li><time datetime="${item.date}">${dateLabel(item.date)}</time><a href="${escape(pageHref('', `${item.seminar}/index.html`))}#${escape(item.id)}">${escape(item.title)}</a></li>`).join('')}</ul>` : '<div class="blank-space" aria-hidden="true"></div>';
const home = hero('Reading Seminars', content.homeCover, '', content.author) + `<div class="paper">${disclosure('introduction-title', 'Introduction of the program', paragraphs(content.introduction))}${section('updates-title','Recent Updates',updateContent)}</div>`;
await writeFile(path.join(output,'index.html'),layout('home',content.title,'',home));
for (const seminar of content.seminars) {
  const body = hero(seminar.title,seminar.cover,'../') + `<div class="paper seminar-paper">${disclosure('information-title','Information',seminarInformation(seminar),'seminar-information')}${history(seminar.entries,'../')}</div>`;
  await mkdir(path.join(output,seminar.id),{recursive:true});
  await writeFile(path.join(output,seminar.id,'index.html'),layout(seminar.id,seminar.title,'../',body));
}
for (const collection of lectureMaterials) {
  const heading = collection.introductionHeading || 'Information & Introduction';
  const mentor = collection.mentor ? `<p><strong>Mentor: ${escape(collection.mentor.name)}</strong> — <a href="${escape(collection.mentor.url)}" target="_blank" rel="noopener" aria-label="${escape(collection.mentor.name)} — faculty profile">Faculty profile</a></p>` : '';
  const informationLink = collection.informationLink ? `<p><a href="${escape(collection.informationLink.url)}" target="_blank" rel="noopener">${escape(collection.informationLink.label)}</a></p>` : '';
  const introduction = (paragraphs(collection.introduction, collection.introductionEmphasis) + informationLink + mentor) || '<div class="blank-space" aria-hidden="true"></div>';
  const body = hero(collection.title,collection.cover,'../') + `<div class="paper seminar-paper">${disclosure('information-title',heading,introduction)}${history(collection.entries,'../')}</div>`;
  await mkdir(path.join(output,collection.id),{recursive:true});
  await writeFile(path.join(output,collection.id,'index.html'),layout(collection.id,collection.title,'../',body));
}
await mkdir(path.join(output,'about'),{recursive:true});
const about = hero('More Information',content.informationCover,'../') + `<div class="paper more-information-paper">${content.aboutSections.filter(item => !item.hidden).map(item => disclosure(item.id,item.title,paragraphs(item.paragraphs) + (item.profiles || []).map(profile => `<p><strong>${escape(profile.name)}</strong> — <a href="${escape(profile.url)}" target="_blank" rel="noopener" aria-label="${escape(profile.name)} — faculty profile">Faculty profile</a></p>`).join('') + (item.pdf ? `<p class="pdf-link"><a href="../assets/notes/${escape(item.pdf)}?v=${revision}" target="_blank" rel="noopener">${escape(item.pdfLabel || 'PDF')}</a></p>` : ''))).join('')}</div>`;
await writeFile(path.join(output,'about','index.html'),layout('about','More Information','../',about));
await writeFile(path.join(output,'.nojekyll'),'');
const sitemapPages = ['', ...collections.map(collection => `${collection.id}/`), 'about/'];
await writeFile(path.join(output,'sitemap.xml'),`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapPages.map(page => `  <url><loc>${escape(new URL(page, content.siteUrl).href)}</loc></url>`).join('\n')}\n</urlset>\n`);
console.log(`Rendered ${sitemapPages.length} pages, including seminars and lecture materials.`);
