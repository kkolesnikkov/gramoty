const DATA_ROOT = new URL('data/', document.baseURI);

async function fetchJson(name) {
  const response = await fetch(new URL(name, DATA_ROOT));
  if (!response.ok) {
    throw new Error(`Не удалось загрузить ${name}: HTTP ${response.status}`);
  }
  return response.json();
}

let textsPromise = null;
let namesPromise = null;

export async function loadCoreData() {
  const [
    meta,
    documents,
    boxplot,
    twoClusters,
    rareClusters,
    towns,
    dates,
  ] = await Promise.all([
    fetchJson('meta.json'),
    fetchJson('documents.json'),
    fetchJson('boxplot.json'),
    fetchJson('twoClusters.json'),
    fetchJson('rareClusters.json'),
    fetchJson('towns.json'),
    fetchJson('dates.json'),
  ]);

  const documentsById = new Map(documents.map((doc) => [doc.id, doc]));

  return {
    meta,
    documents,
    documentsById,
    boxplot,
    twoClusters,
    rareClusters,
    towns,
    dates,
  };
}

export function loadTexts() {
  if (!textsPromise) {
    textsPromise = fetchJson('texts.json').catch((error) => {
      textsPromise = null;
      throw error;
    });
  }
  return textsPromise;
}

export function loadNames() {
  if (!namesPromise) {
    namesPromise = fetchJson('names.json').catch((error) => {
      namesPromise = null;
      throw error;
    });
  }
  return namesPromise;
}
