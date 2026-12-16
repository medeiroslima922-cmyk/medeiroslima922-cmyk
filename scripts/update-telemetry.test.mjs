import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { collect, render, graphql, languageChart } from './update-telemetry.mjs';

const repo = (isPrivate, name, size) => ({ isPrivate, languages: { pageInfo: { hasNextPage: false }, edges: [{ size, node: { name, color: '#123456' } }] } });

test('pagina todos os repositórios e soma linguagens e contribuições do ano', async () => {
  const calls = [];
  const request = async (_token, query, variables) => {
    calls.push({ query, variables });
    if (calls.length < 3) return { user: { repositories: {
      pageInfo: { hasNextPage: calls.length === 1, endCursor: 'next' },
      nodes: [repo(calls.length === 2, 'C#', calls.length * 10)],
    } } };
    return { user: { contributionsCollection: { contributionCalendar: {
      totalContributions: 7,
      weeks: [{ contributionDays: [
        { date: '2025-12-31', contributionCount: 99 },
        { date: '2026-01-01', contributionCount: 3 },
        { date: '2026-01-02', contributionCount: 4 },
      ] }],
    } } } };
  };
  const stats = await collect('unused', true, new Date('2026-12-16T12:00:00Z'), request);
  assert.equal(stats.publicRepos, 1);
  assert.equal(stats.privateRepos, 1);
  assert.equal(stats.languages[0].size, 30);
  assert.equal(stats.months[0], 7);
  assert.equal(calls[1].variables.cursor, 'next');
  assert.ok(!calls[0].query.includes('privacy: PUBLIC'));
});

test('o token padrão solicita somente repositórios públicos', async () => {
  let firstQuery;
  const request = async (_token, query) => {
    if (!firstQuery) { firstQuery = query; return { user: { repositories: { pageInfo: { hasNextPage: false }, nodes: [] } } }; }
    return { user: { contributionsCollection: { contributionCalendar: { totalContributions: 0, weeks: [] } } } };
  };
  await collect('unused', false, new Date('2026-12-16T12:00:00Z'), request);
  assert.match(firstQuery, /privacy: PUBLIC/);
});

test('erros HTTP e GraphQL impedem publicação de dados incompletos', async () => {
  await assert.rejects(graphql('unused', '', {}, async () => ({ ok: false, status: 403 })), /HTTP 403/);
  await assert.rejects(graphql('unused', '', {}, async () => ({ ok: true, json: async () => ({ data: {}, errors: [{}] }) })), /não retornou/);
});

test('agrupa linguagens menores e mantém os percentuais em 100%', () => {
  const result = languageChart(Array.from({ length: 8 }, (_, i) => ({ name: `L${i}`, size: 1 })));
  assert.match(result.summary, /Outras/);
  const percentages = [...result.summary.matchAll(/(\d+)%/g)].map(match => Number(match[1]));
  assert.equal(percentages.reduce((a, b) => a + b, 0), 100);
  assert.doesNotMatch(languageChart([]).svg, /NaN|Infinity/);
});

test('renderiza dados reais, escapa XML e preserva o conteúdo do README', async () => {
  const template = await readFile(new URL('./telemetry-template.svg', import.meta.url), 'utf8');
  const readme = '<img src="assets/telemetry.svg" alt="Antigo" />\n\n### Demo\n| [Projeto](url) | Teste |';
  const stats = { publicRepos: 2, privateRepos: 1, includePrivate: true, contributions: 12,
    months: [0, 12, ...Array(10).fill(0)], year: 2026, updated: '16/12/2026',
    languages: [{ name: 'A&B<test>', size: 100, color: '#123456' }] };
  const result = render(template, readme, stats);
  assert.doesNotMatch(result.svg, /\{\{|NaN|Infinity|119 EM/);
  assert.match(result.svg, /A&amp;B&lt;test&gt;/);
  assert.match(result.svg, /PICO 12 · FEV/);
  assert.match(result.svg, /2 PÚBLICOS \+ 1 PRIVADOS/);
  assert.ok(result.readme.endsWith('\n\n### Demo\n| [Projeto](url) | Teste |'));
  assert.match(result.readme, /12 contribuições/);
});

test('sem contribuições e linguagens o gráfico continua válido', async () => {
  const template = await readFile(new URL('./telemetry-template.svg', import.meta.url), 'utf8');
  const result = render(template, '', { publicRepos: 0, privateRepos: 0, includePrivate: false,
    contributions: 0, months: Array(12).fill(0), year: 2026, languages: [], updated: '16/12/2026' });
  assert.doesNotMatch(result.svg, /NaN|Infinity|\{\{/);
  assert.match(result.svg, /Sem dados de linguagens/);
  assert.doesNotMatch(result.svg, /REPOS TOTAIS/);
});

