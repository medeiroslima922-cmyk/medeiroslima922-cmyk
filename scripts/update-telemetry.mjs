import { readFile, writeFile, rename, rm } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

export const ROOT = fileURLToPath(new URL('../', import.meta.url));
const OWNER = 'medeiroslima922-cmyk';
const COLORS = ['#A78BFA', '#FF6B6B', '#D94A64', '#38BDF8', '#F4C95D', '#7890A8'];
const MONTHS = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
export const escapeXml = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);

export async function graphql(token, query, variables, fetcher = fetch) {
  const response = await fetcher('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'profile-telemetry' },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) throw new Error(`GitHub API: HTTP ${response.status}`);
  const result = await response.json();
  if (result.errors?.length || !result.data) throw new Error('GitHub GraphQL não retornou todos os dados.');
  return result.data;
}

export async function collect(token, includePrivate, now = new Date(), request = graphql) {
  // The default Actions token can read public profile data. A personal token may
  // additionally read private repositories selected by the owner.
  const repositories = [];
  let cursor = null;
  const privacy = includePrivate ? '' : ', privacy: PUBLIC';
  do {
    const data = await request(token, `query($login: String!, $cursor: String) {
      user(login: $login) {
        repositories(first: 100, after: $cursor, ownerAffiliations: OWNER${privacy}) {
          pageInfo { hasNextPage endCursor }
          nodes { isPrivate languages(first: 100) {
            pageInfo { hasNextPage } edges { size node { name color } }
          } }
        }
      }
    }`, { login: OWNER, cursor });
    const connection = data.user?.repositories;
    if (!connection) throw new Error('Perfil não encontrado.');
    for (const repo of connection.nodes) {
      if (repo.languages.pageInfo.hasNextPage) throw new Error('Paginação de linguagens incompleta.');
      repositories.push(repo);
    }
    const next = connection.pageInfo.hasNextPage ? connection.pageInfo.endCursor : null;
    if (connection.pageInfo.hasNextPage && (!next || next === cursor)) throw new Error('Paginação de repositórios incompleta.');
    cursor = next;
  } while (cursor);

  const year = Number(new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'America/Sao_Paulo' }).format(now));
  const from = `${year}-01-01T00:00:00-03:00`;
  const data = await request(token, `query($login: String!, $from: DateTime!, $to: DateTime!) {
    user(login: $login) {
      contributionsCollection(from: $from, to: $to) {
        contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } }
      }
    }
  }`, { login: OWNER, from, to: now.toISOString() });
  const calendar = data.user?.contributionsCollection?.contributionCalendar;
  if (!calendar || !Number.isInteger(calendar.totalContributions)) throw new Error('Calendário indisponível.');
  const months = Array(12).fill(0);
  for (const week of calendar.weeks) for (const day of week.contributionDays) {
    if (Number(day.date.slice(0, 4)) === year) months[Number(day.date.slice(5, 7)) - 1] += day.contributionCount;
  }
  const languages = new Map();
  for (const repo of repositories) for (const { size, node } of repo.languages.edges) {
    const current = languages.get(node.name) || { name: node.name, size: 0, color: node.color };
    current.size += size;
    languages.set(node.name, current);
  }
  return { year, months, contributions: calendar.totalContributions,
    publicRepos: repositories.filter(r => !r.isPrivate).length,
    privateRepos: repositories.filter(r => r.isPrivate).length,
    includePrivate, languages: [...languages.values()].sort((a, b) => b.size - a.size || a.name.localeCompare(b.name)),
    updated: new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' }).format(now) };
}

export function languageChart(languages) {
  const total = languages.reduce((sum, item) => sum + item.size, 0);
  if (!total) return { svg: '<text x="554" y="318" font-size="12" fill="#A8B6C7">Sem dados de linguagens</text>', summary: 'Sem dados de linguagens.' };
  const shown = languages.slice(0, 5).map(item => ({ ...item }));
  if (languages.length > 5) shown.push({ name: 'Outras', size: languages.slice(5).reduce((s, l) => s + l.size, 0), color: '#7890A8' });
  // Largest remainder rounding keeps the visible percentages at exactly 100%.
  const percentages = shown.map(item => item.size * 100 / total);
  const rounded = percentages.map(Math.floor);
  const order = percentages.map((value, i) => ({ i, fraction: value - rounded[i] })).sort((a, b) => b.fraction - a.fraction);
  for (let i = 0, missing = 100 - rounded.reduce((a, b) => a + b, 0); i < missing; i++) rounded[order[i].i]++;
  let offset = 0;
  let svg = '<g class="ring" style="animation-delay:.75s"><circle cx="596" cy="318" r="50" fill="none" stroke="#1B334A" stroke-width="14"/>';
  shown.forEach((item, i) => {
    const amount = percentages[i];
    const color = /^#[0-9a-fA-F]{6}$/.test(item.color || '') ? item.color : COLORS[i];
    svg += `<circle cx="596" cy="318" r="50" fill="none" stroke="${color}" stroke-width="14" pathLength="100" stroke-dasharray="${amount.toFixed(4)} ${(100 - amount).toFixed(4)}" stroke-dashoffset="${(-offset).toFixed(4)}" transform="rotate(-90 596 318)"/>`;
    offset += amount;
  });
  svg += `<text x="596" y="322" font-size="22" font-weight="800" fill="#F4F7FB" text-anchor="middle">${rounded[0]}%</text><text x="596" y="338" font-size="10.5" fill="#A8B6C7" text-anchor="middle">${escapeXml(shown[0].name)}</text></g>`;
  shown.forEach((item, i) => {
    const y = 258 + i * 23;
    const color = /^#[0-9a-fA-F]{6}$/.test(item.color || '') ? item.color : COLORS[i];
    const label = escapeXml(item.name.length > 16 ? item.name.slice(0, 15) + '…' : item.name);
    svg += `<g class="enter" style="animation-delay:${(1 + i * .08).toFixed(2)}s"><title>${escapeXml(item.name)}</title><circle cx="674" cy="${y}" r="4" fill="${color}"/><text x="686" y="${y + 4}" font-size="12.5" fill="#F4F7FB">${label}</text><text x="810" y="${y + 4}" class="mono" font-size="11" fill="#7890A8" text-anchor="end">${rounded[i]}%</text></g>`;
  });
  return { svg, summary: shown.map((item, i) => `${item.name} ${rounded[i]}%`).join(', ') + '.' };
}

export function render(template, readme, stats) {
  const highlights = (readme.match(/^\| \[/gm) || []).length;
  const demos = (readme.match(/^### /gm) || []).length;
  const chart = languageChart(stats.languages);
  const scope = stats.includePrivate ? `${stats.publicRepos} PÚBLICOS + ${stats.privateRepos} PRIVADOS` : `${stats.publicRepos} REPOSITÓRIOS PÚBLICOS`;
  const description = `${stats.publicRepos + stats.privateRepos} repositórios ${stats.includePrivate ? 'acessíveis' : 'públicos'}; ${stats.contributions} contribuições em ${stats.year}, conforme o calendário do GitHub; ${highlights} projetos em destaque e ${demos} demonstrações. Linguagens nos repositórios ${stats.includePrivate ? 'acessíveis' : 'públicos'}: ${chart.summary}`;
  const peak = Math.max(...stats.months);
  const points = stats.months.map((count, i) => [48 + i * 41, 376 - (peak ? count * 120 / peak : 0)]);
  const line = points.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${Number(y.toFixed(2))}`).join(' ');
  const peakIndex = stats.months.indexOf(peak);
  const [peakX, peakY] = points[peakIndex];
  const values = { DESCRIPTION: escapeXml(description), REPOSITORY_SCOPE: escapeXml(scope),
    REPOS: stats.publicRepos + stats.privateRepos, REPOS_LABEL: stats.includePrivate ? 'REPOS ACESSÍVEIS' : 'REPOS PÚBLICOS',
    CONTRIBUTIONS: stats.contributions, YEAR: stats.year, HIGHLIGHTS: highlights, DEMOS: demos,
    CONTRIBUTION_PATH: line, CONTRIBUTION_AREA: `${line} L499 376 Z`,
    PEAK_X: peakX, PEAK_Y: peakY, PEAK_LABEL_X: peakX < 100 ? peakX + 10 : peakX - 10,
    PEAK_LABEL_Y: peakY - 10, PEAK_ANCHOR: peakX < 100 ? 'start' : 'end',
    PEAK_LABEL: `PICO ${peak} · ${MONTHS[peakIndex]}`,
    LANGUAGE_SCOPE: stats.includePrivate ? 'LINGUAGENS · REPOS ACESSÍVEIS' : 'LINGUAGENS · REPOS PÚBLICOS',
    LANGUAGES: chart.svg, UPDATED: stats.updated };
  const svg = template.replace(/\{\{([A-Z_]+)\}\}/g, (_, key) => {
    if (!(key in values)) throw new Error(`Marcador desconhecido: ${key}`);
    return values[key];
  });
  const updatedReadme = readme.replace(/(<img src="assets\/telemetry\.svg"[^>]*alt=")[^"]*(")/, (_, start, end) => start + escapeXml(description) + end);
  return { svg, readme: updatedReadme };
}

export async function main() {
  const token = process.env.METRICS_TOKEN || process.env.GITHUB_TOKEN;
  if (!token) throw new Error('GITHUB_TOKEN ou METRICS_TOKEN é necessário.');
  const stats = await collect(token, Boolean(process.env.METRICS_TOKEN));
  const readmePath = path.join(ROOT, 'README.md');
  const outputPath = path.join(ROOT, 'assets/telemetry.svg');
  const [template, readme] = await Promise.all([
    readFile(path.join(ROOT, 'scripts/telemetry-template.svg'), 'utf8'), readFile(readmePath, 'utf8')]);
  const rendered = render(template, readme, stats);
  // Do not touch the published snapshot if the API fails or rendering fails.
  try {
    await writeFile(outputPath + '.tmp', rendered.svg, 'utf8');
    await writeFile(readmePath + '.tmp', rendered.readme, 'utf8');
    await rename(outputPath + '.tmp', outputPath);
    await rename(readmePath + '.tmp', readmePath);
  } finally {
    await Promise.all([rm(outputPath + '.tmp', { force: true }), rm(readmePath + '.tmp', { force: true })]);
  }
  console.log(`Telemetria atualizada: ${stats.publicRepos} públicos, ${stats.privateRepos} privados acessíveis.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}

