// Lance la lecture d'un fichier dans le worker et renvoie le tableau de lignes brutes.
export default function readTillFile(file) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./readFile.worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      worker.terminate();
      if (data.error) reject(new Error(data.error));
      else resolve(data.table);
    };
    worker.onerror = (e) => {
      worker.terminate();
      reject(new Error(e.message || 'Lecture du fichier impossible'));
    };
    file.arrayBuffer().then((buffer) => worker.postMessage({ buffer, name: file.name }, [buffer]), reject);
  });
}
