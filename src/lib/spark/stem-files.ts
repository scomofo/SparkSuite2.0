export type StemFile = { file: File; path: string };

export function pickedStemFiles(files: FileList): StemFile[] {
  return Array.from(files, (file) => ({ file, path: file.webkitRelativePath || file.name }));
}

async function collectFiles(entry: FileSystemEntry, files: StemFile[]): Promise<void> {
  if (entry.isFile) {
    const file = await new Promise<File>((resolve, reject) =>
      (entry as FileSystemFileEntry).file(resolve, reject),
    );
    files.push({ file, path: entry.fullPath.replace(/^\//, "") });
    return;
  }
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  // Browsers can return a directory in batches. Only an empty batch marks its end.
  for (;;) {
    const entries = await new Promise<FileSystemEntry[]>((resolve, reject) =>
      reader.readEntries(resolve, reject),
    );
    if (!entries.length) return;
    for (const child of entries) await collectFiles(child, files);
  }
}

export async function droppedStemFiles(transfer: DataTransfer): Promise<StemFile[]> {
  const items = Array.from(transfer.items ?? []).filter((item) => item.kind === "file");
  if (!items.length) return pickedStemFiles(transfer.files);
  // Capture each entry/file during the drop event, before the drag data store closes.
  const groups = items.map(async (item) => {
    const entry = item.webkitGetAsEntry?.();
    if (entry?.isDirectory) {
      const files: StemFile[] = [];
      await collectFiles(entry, files);
      return files;
    }
    const file = item.getAsFile();
    return file ? [{ file, path: file.webkitRelativePath || file.name }] : [];
  });
  return (await Promise.all(groups)).flat();
}
