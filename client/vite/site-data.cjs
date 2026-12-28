/**
 * Works out what data every page needs, straight from curriculum.json.
 *
 * It reads the same GraphQL queries the page components already contain, so
 * there is nothing to keep in sync, but it answers them with a small evaluator
 * instead of a database.
 */
const fs = require('fs');
const path = require('path');
const { parse } = require('graphql');

const {
  getSuperblockStructure
} = require('@freecodecamp/curriculum/file-handler');
const {
  superBlockToFilename
} = require('@freecodecamp/curriculum/build-curriculum');
const {
  createChallengePages,
  createSuperBlockIntroPages
} = require('../utils/gatsby');
const { homeLocation } = require('../config/env.json');

const CLIENT = path.resolve(__dirname, '..');
const SRC = path.join(CLIENT, 'src');
const CURRICULUM = path.resolve(
  CLIENT,
  '../curriculum/generated/curriculum.json'
);

// The fields a page needs to know about its neighbours (next lesson, project
// preview). Taken from gatsby-source-challenges.
const PAGE_CONTEXT_FIELDS = `{
  id
  challenge {
    block blockLabel blockLayout certification challengeType dashedName demoType
    disableLoopProtectTests disableLoopProtectPreview
    fields { slug blockHashSlug }
    id isLastChallengeInBlock order
    required { link src }
    challengeOrder
    challengeFiles { name ext contents history fileKey }
    saveSubmissionToDB
    solutions { contents ext history fileKey }
    superBlock superOrder template usesMultifileEditor chapter module
  }
}`;

// Shared data that a page's components read with useStaticQuery. It is loaded
// together with the page.
const LESSON = ['GetAllCurriculumData', 'XpChallengeNodes'];
const SHARED_DATA = {
  default: LESSON,
  'exam/show': [...LESSON, 'getPrerequisiteChallenges'],
  'exam-download/show': ['getPrerequisiteChallenges'],
  'Introduction/super-block-intro': []
};

function findQueries(dir = SRC, found = {}) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) findQueries(file, found);
    else if (/(?<!\.test)\.tsx?$/.test(entry.name)) {
      const source = fs.readFileSync(file, 'utf8');
      for (const [, text] of source.matchAll(/graphql`([^`]*)`/g)) {
        const operation = parse(text).definitions[0];
        found[operation.name.value] = { operation, file };
      }
    }
  }
  return found;
}

// GraphQL answers with null for anything that is missing.
function pick(value, selectionSet) {
  if (value === null || value === undefined) return null;
  if (!selectionSet) return value;
  if (Array.isArray(value)) return value.map(v => pick(v, selectionSet));
  const result = {};
  for (const { name, selectionSet: inner } of selectionSet.selections) {
    result[name.value] = pick(value[name.value], inner);
  }
  return result;
}

function toValue(ast, variables) {
  switch (ast.kind) {
    case 'Variable':
      return variables[ast.name.value];
    case 'ListValue':
      return ast.values.map(v => toValue(v, variables));
    case 'ObjectValue':
      return Object.fromEntries(
        ast.fields.map(f => [f.name.value, toValue(f.value, variables)])
      );
    case 'IntValue':
      return Number(ast.value);
    default:
      return ast.value;
  }
}

const matches = (value, filter) =>
  Object.entries(filter).every(([key, expected]) => {
    if (key === 'eq') return value === expected;
    if (key === 'in') return expected.includes(value);
    return matches(value?.[key], expected);
  });

function sortNodes(nodes, sort) {
  const keys = sort.map(rule => {
    const keyPath = [];
    while (typeof rule === 'object') {
      const [key] = Object.keys(rule);
      keyPath.push(key);
      rule = rule[key];
    }
    if (rule !== 'ASC') throw Error(`Sorting by ${rule} is not supported`);
    return keyPath;
  });
  const read = (node, keyPath) => keyPath.reduce((v, k) => v?.[k], node);
  return [...nodes].sort((a, b) => {
    for (const key of keys) {
      const difference = read(a, key) - read(b, key);
      if (difference) return difference;
    }
    return 0;
  });
}

const CERTIFICATE = 7;

function toNode(challenge) {
  if (challenge.challengeType === CERTIFICATE) {
    return { id: challenge.id, challenge };
  }
  const { superBlock, block, dashedName } = challenge;
  challenge.fields = {
    slug: `/learn/${superBlock}/${block}/${dashedName}`,
    blockHashSlug: `/learn/${superBlock}/#${block}`
  };
  return { id: challenge.fields.slug, challenge };
}

function createSite(curriculum) {
  const queries = findQueries();
  const queryByFile = {};
  for (const { operation, file } of Object.values(queries)) {
    queryByFile[file] = operation;
  }

  let challenges = Object.values(curriculum)
    .flatMap(({ blocks }) => Object.values(blocks))
    .flatMap(block => block.challenges);

  let tables;
  let byId;
  let bySuperBlock;
  let pages;

  function build() {
    const nodes = challenges.map(toNode);
    const challengeNodes = nodes.filter(
      n => n.challenge.challengeType !== CERTIFICATE
    );
    byId = new Map();
    bySuperBlock = new Map();
    for (const node of challengeNodes) {
      if (byId.has(node.id)) {
        throw Error(
          `Challenge slugs must be unique, but ${node.id} already exists.`
        );
      }
      byId.set(node.id, node);
      const { superBlock } = node.challenge;
      if (!bySuperBlock.has(superBlock)) bySuperBlock.set(superBlock, []);
      bySuperBlock.get(superBlock).push(node);
    }
    tables = {
      ChallengeNode: challengeNodes,
      CertificateNode: nodes.filter(
        n => n.challenge.challengeType === CERTIFICATE
      ),
      SuperBlockStructure: Object.keys(superBlockToFilename).map(
        superBlock => ({
          ...getSuperblockStructure(superBlockToFilename[superBlock]),
          superBlock
        })
      )
    };

    pages = new Map();
    const createPage = ({ path: pagePath, component, context }) => {
      const template = path
        .relative(path.join(SRC, 'templates'), component)
        .replace(/^Challenges\//, '')
        .replace(/\.tsx$/, '');
      pages.set(pagePath.replace(/\/$/, ''), { template, component, context });
    };

    const fields = parse(PAGE_CONTEXT_FIELDS).definitions[0].selectionSet;
    const sorted = sortNodes(challengeNodes, [
      { challenge: { superOrder: 'ASC' } },
      { challenge: { order: 'ASC' } },
      { challenge: { challengeOrder: 'ASC' } }
    ]).map(node => pick(node, fields));

    const next = {};
    const previous = {};
    sorted.forEach((node, i) => {
      if (sorted[i + 1]) next[node.id] = sorted[i + 1].id;
      if (sorted[i - 1]) previous[node.id] = sorted[i - 1].id;
    });
    sorted.forEach(
      createChallengePages(createPage, {
        idToNextPathCurrentCurriculum: next,
        idToPrevPathCurrentCurriculum: previous
      })
    );
    tables.SuperBlockStructure.forEach(createSuperBlockIntroPages(createPage));
  }

  function find(type, filter) {
    if (type === 'ChallengeNode') {
      const id = filter.id?.eq;
      if (id) return byId.has(id) ? [byId.get(id)] : [];
      const superBlock = filter.challenge?.superBlock?.eq;
      if (superBlock) return bySuperBlock.get(superBlock) ?? [];
    }
    return tables[type].filter(node => matches(node, filter));
  }

  function run(operation, variables = {}) {
    const data = {};
    for (const field of operation.selectionSet.selections) {
      const name = field.name.value;
      const args = Object.fromEntries(
        field.arguments.map(a => [a.name.value, toValue(a.value, variables)])
      );
      if (name === 'site') {
        data.site = pick(
          { siteMetadata: { title: 'freeCodeCamp', siteUrl: homeLocation } },
          field.selectionSet
        );
      } else if (name.startsWith('all')) {
        let nodes = find(name.slice(3), args.filter ?? {});
        if (args.sort) nodes = sortNodes(nodes, [args.sort].flat());
        data[name] = pick(
          { nodes, edges: nodes.map(node => ({ node })) },
          field.selectionSet
        );
      } else {
        const type = name[0].toUpperCase() + name.slice(1);
        data[name] = pick(find(type, args)[0], field.selectionSet);
      }
    }
    return data;
  }

  build();

  return {
    paths: () => [...pages.keys()],
    page(pagePath) {
      const page = pages.get(pagePath);
      if (!page) return null;
      const { template, component, context } = page;
      return {
        template,
        shared: SHARED_DATA[template] ?? SHARED_DATA.default,
        data: run(queryByFile[component], context),
        pageContext: context
      };
    },
    // Queries that belong to no particular page: shared data and /learn.
    sharedNames: () =>
      Object.keys(queries).filter(
        name => queries[name].operation.variableDefinitions.length === 0
      ),
    shared: name => queries[name] && run(queries[name].operation),
    // Used by the development server when a lesson file changes. Lessons don't
    // know which file they came from, so they are matched on their id.
    replace(replacements) {
      const key = c => `${c.superBlock}/${c.block}/${c.id}`;
      const updated = new Map();
      for (const c of replacements) {
        // Rebuilding a single lesson leaves these out.
        const { chapter, module } =
          challenges.find(
            other =>
              other.superBlock === c.superBlock && other.block === c.block
          ) ?? {};
        updated.set(key(c), { chapter, module, ...c });
      }
      challenges.forEach((challenge, i) => {
        const replacement = updated.get(key(challenge));
        if (!replacement) return;
        challenges[i] = replacement;
        updated.delete(key(challenge));
      });
      challenges.push(...updated.values());
      build();
    },
    // Lesson files are named after the lesson's id or, in older courses, its
    // dashed name.
    remove(block, name) {
      challenges = challenges.filter(
        c => c.block !== block || (c.id !== name && c.dashedName !== name)
      );
      build();
    }
  };
}

exports.CURRICULUM = CURRICULUM;
exports.loadSite = () =>
  createSite(JSON.parse(fs.readFileSync(CURRICULUM, 'utf8')));
