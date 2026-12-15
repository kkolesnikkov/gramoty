const DATA_ROOT = new URL('data/', document.baseURI);

async function fetchJson(name) {
  const response = await fetch(new URL(name, DATA_ROOT));
  if (!response.ok) {
    throw new Error(`Не удалось загрузить ${name}: HTTP ${response.status}`);
  }
  return response.json();
}

/** Обёртка: сообщает о завершении каждого запроса (для прогресса загрузки). */
function track(promise, onProgress) {
  return promise.then(
    (value) => {
      onProgress?.();
      return value;
    },
    (error) => {
      onProgress?.();
      throw error;
    },
  );
}

let textsPromise = null;
let namesPromise = null;

export async function loadCoreData(onProgress) {
  const [
    meta,
    documents,
    boxplot,
    twoClusters,
    rareClusters,
    towns,
    dates,
  ] = await Promise.all([
    track(fetchJson('meta.json'), onProgress),
    track(fetchJson('documents.json'), onProgress),
    track(fetchJson('boxplot.json'), onProgress),
    track(fetchJson('twoClusters.json'), onProgress),
    track(fetchJson('rareClusters.json'), onProgress),
    track(fetchJson('towns.json'), onProgress),
    track(fetchJson('dates.json'), onProgress),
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

export function loadTexts(onProgress) {
  if (!textsPromise) {
    textsPromise = track(fetchJson('texts.json'), onProgress).catch((error) => {
      textsPromise = null;
      throw error;
    });
  }
  return textsPromise;
}

export function loadNames(onProgress) {
  if (!namesPromise) {
    namesPromise = track(fetchJson('names.json'), onProgress).catch((error) => {
      namesPromise = null;
      throw error;
    });
  }
  return namesPromise;
}
