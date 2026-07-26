"use client";

interface StorageIndicatorProps {
  usage?: number;
  quota?: number;
  onRequestPersistentStorage: () => void;
}

function formatBytes(bytes?: number): string {
  if (!bytes) return "calculating…";
  const units = ["B", "KB", "MB", "GB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index ? 1 : 0)} ${units[index]}`;
}

export function StorageIndicator({ usage, quota, onRequestPersistentStorage }: StorageIndicatorProps) {
  const percent = quota && usage ? Math.min(100, Math.round((usage / quota) * 100)) : 0;
  return <div className="storage-indicator"><div><span>LOCAL STORAGE</span><strong>{formatBytes(usage)} {quota ? `/ ${formatBytes(quota)}` : ""}</strong></div><i><b style={{ width: `${percent}%` }} /></i><button onClick={onRequestPersistentStorage}>Protect library</button></div>;
}
