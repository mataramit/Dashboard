import type { SignageMediaItem } from '../types';

const DRIVE_FOLDER_NAME = 'Aston Inn Mataram - Signage Media';
const DRIVE_FILES_ENDPOINT = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_ENDPOINT = 'https://www.googleapis.com/upload/drive/v3/files';

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const ALLOWED_VIDEO_MIMES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-m4v',
  'video/m4v',
]);

const ALLOWED_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.mp4',
  '.webm',
  '.mov',
  '.m4v',
]);

const MAX_DRIVE_UPLOAD_SIZE_BYTES = 300 * 1024 * 1024; // 300 MB per media file
const MAX_UPLOAD_FILES = 20;

export class GoogleDriveAuthExpiredError extends Error {
  constructor(message = 'Sesi Google Drive telah berakhir. Hubungkan kembali akun Google Anda.') {
    super(message);
    this.name = 'GoogleDriveAuthExpiredError';
  }
}

export interface DriveSignageFileEntry {
  fileId: string;
  name: string;
  mimeType: string;
  type: 'image' | 'video';
  sizeBytes: number | null;
  createdTime: string;
  thumbnailLink?: string;
}

export function extractGoogleDriveFileId(urlOrId: string): string | null {
  const trimmed = (urlOrId || '').trim();
  if (!trimmed) return null;
  const proxyMatch = trimmed.match(/\/api\/signage\/gdrive\/([a-zA-Z0-9_-]{10,120})(?:\?.*)?$/);
  if (proxyMatch) return proxyMatch[1];
  const lh3Match = trimmed.match(/lh3\.googleusercontent\.com\/d\/([a-zA-Z0-9_-]{10,120})/);
  if (lh3Match) return lh3Match[1];
  const driveViewMatch = trimmed.match(/\/d\/([a-zA-Z0-9_-]{10,120})/);
  if (driveViewMatch) return driveViewMatch[1];
  if (/^[a-zA-Z0-9_-]{10,120}$/.test(trimmed)) return trimmed;
  return null;
}

export function buildSignageDriveUrl(fileId: string): string {
  return `/api/signage/gdrive/${encodeURIComponent(fileId)}`;
}

function getFileExt(name: string): string {
  const dotIdx = name.lastIndexOf('.');
  return dotIdx >= 0 ? name.slice(dotIdx).toLowerCase() : '';
}

function inferMediaType(mimeType: string, filename: string): 'image' | 'video' {
  if (mimeType.startsWith('video/') || ALLOWED_VIDEO_MIMES.has(mimeType)) {
    return 'video';
  }
  const ext = getFileExt(filename);
  if (ext === '.mp4' || ext === '.webm' || ext === '.mov' || ext === '.m4v') {
    return 'video';
  }
  return 'image';
}

function inferFallbackMime(file: File): string {
  if (file.type && file.type.trim()) return file.type.trim();
  const ext = getFileExt(file.name || '');
  switch (ext) {
    case '.mp4':
    case '.m4v':
      return 'video/mp4';
    case '.webm':
      return 'video/webm';
    case '.mov':
      return 'video/quicktime';
    case '.png':
      return 'image/png';
    case '.webp':
      return 'image/webp';
    case '.gif':
      return 'image/gif';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    default:
      return 'application/octet-stream';
  }
}

function validateSignageFiles(files: File[]): void {
  if (files.length === 0) {
    throw new Error('Pilih minimal satu foto atau video.');
  }
  if (files.length > MAX_UPLOAD_FILES) {
    throw new Error('Maksimal 20 file dalam satu kali upload.');
  }
  for (const file of files) {
    if (file.size > MAX_DRIVE_UPLOAD_SIZE_BYTES) {
      throw new Error(
        `Ukuran file "${file.name}" terlalu besar. Maksimal 300 MB per file.`
      );
    }
    const ext = getFileExt(file.name || '');
    const isExtAllowed = ALLOWED_EXTENSIONS.has(ext);
    const isMimeAllowed = file.type
      ? ALLOWED_IMAGE_MIMES.has(file.type) || ALLOWED_VIDEO_MIMES.has(file.type)
      : isExtAllowed;
    if (!isMimeAllowed || (ext && !isExtAllowed)) {
      throw new Error(
        `Format "${file.name}" tidak didukung. Gunakan foto (JPG, PNG, WEBP, GIF) atau video (MP4, WEBM, MOV).`
      );
    }
  }
}

async function parseDriveErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as {
      error?: { message?: string };
    };
    if (data?.error?.message) {
      return data.error.message;
    }
  } catch {
    // Ignore non-JSON error body
  }
  return fallback;
}

async function ensureSignageDriveFolder(accessToken: string): Promise<string> {
  const query = encodeURIComponent(
    `mimeType='application/vnd.google-apps.folder' and name='${DRIVE_FOLDER_NAME}' and trashed=false`
  );
  const searchRes = await fetch(
    `${DRIVE_FILES_ENDPOINT}?q=${query}&fields=files(id,name)&pageSize=5`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (searchRes.status === 401 || searchRes.status === 403) {
    throw new GoogleDriveAuthExpiredError();
  }
  if (!searchRes.ok) {
    throw new Error(
      await parseDriveErrorMessage(
        searchRes,
        'Gagal mengakses folder Google Drive.'
      )
    );
  }

  const searchJson = (await searchRes.json()) as {
    files?: Array<{ id?: string; name?: string }>;
  };
  const existingId = searchJson.files?.[0]?.id;
  if (existingId) {
    return existingId;
  }

  const createRes = await fetch(`${DRIVE_FILES_ENDPOINT}?fields=id`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
    },
    body: JSON.stringify({
      name: DRIVE_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });

  if (createRes.status === 401 || createRes.status === 403) {
    throw new GoogleDriveAuthExpiredError();
  }
  if (!createRes.ok) {
    throw new Error(
      await parseDriveErrorMessage(
        createRes,
        'Gagal membuat folder media signage di Google Drive.'
      )
    );
  }

  const created = (await createRes.json()) as { id?: string };
  if (!created.id) {
    throw new Error('Google Drive tidak mengembalikan ID folder.');
  }
  return created.id;
}

export async function ensureGoogleDriveFilePublic(
  fileId: string,
  accessToken: string
): Promise<void> {
  const permRes = await fetch(
    `${DRIVE_FILES_ENDPOINT}/${encodeURIComponent(fileId)}/permissions`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
      },
      body: JSON.stringify({
        role: 'reader',
        type: 'anyone',
      }),
    }
  );

  if (permRes.status === 401) {
    throw new GoogleDriveAuthExpiredError();
  }
  if (!permRes.ok) {
    throw new Error(
      await parseDriveErrorMessage(
        permRes,
        'Gagal mengatur izin baca publik file di Google Drive agar TV dapat memutar media.'
      )
    );
  }
}

async function uploadSingleFileResumable(
  file: File,
  folderId: string,
  accessToken: string
): Promise<SignageMediaItem> {
  const mimeType = inferFallbackMime(file);
  const safeName = (file.name || `signage-${Date.now()}`).slice(0, 140);

  const initRes = await fetch(
    `${DRIVE_UPLOAD_ENDPOINT}?uploadType=resumable&fields=id,name,mimeType`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': mimeType,
        'X-Upload-Content-Length': String(file.size),
      },
      body: JSON.stringify({
        name: safeName,
        parents: [folderId],
        mimeType,
      }),
    }
  );

  if (initRes.status === 401 || initRes.status === 403) {
    throw new GoogleDriveAuthExpiredError();
  }
  if (!initRes.ok) {
    throw new Error(
      await parseDriveErrorMessage(
        initRes,
        `Gagal memulai upload "${safeName}" ke Google Drive.`
      )
    );
  }

  const uploadUrl = initRes.headers.get('Location');
  if (!uploadUrl) {
    throw new Error(
      `Google Drive tidak memberikan URL upload resumable untuk "${safeName}".`
    );
  }

  const uploadRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': mimeType,
    },
    body: file,
  });

  if (uploadRes.status === 401 || uploadRes.status === 403) {
    throw new GoogleDriveAuthExpiredError();
  }
  if (!uploadRes.ok) {
    throw new Error(
      await parseDriveErrorMessage(
        uploadRes,
        `Gagal mengunggah "${safeName}" ke Google Drive.`
      )
    );
  }

  const uploaded = (await uploadRes.json()) as {
    id?: string;
    name?: string;
    mimeType?: string;
  };
  if (!uploaded.id) {
    throw new Error(`Upload "${safeName}" berhasil tetapi ID file tidak ditemukan.`);
  }

  await ensureGoogleDriveFilePublic(uploaded.id, accessToken);

  const finalName = (uploaded.name || safeName).slice(0, 120);
  const finalMime = (uploaded.mimeType || mimeType).slice(0, 80);

  return {
    id: `med-${crypto.randomUUID().slice(0, 8)}`,
    type: inferMediaType(finalMime, finalName),
    url: buildSignageDriveUrl(uploaded.id),
    driveFileId: uploaded.id,
    originalName: finalName,
    mimeType: finalMime,
  };
}

export async function uploadSignageFilesToGoogleDrive(
  files: File[],
  accessToken: string
): Promise<SignageMediaItem[]> {
  validateSignageFiles(files);
  const folderId = await ensureSignageDriveFolder(accessToken);

  const items: SignageMediaItem[] = [];
  for (const file of files) {
    const item = await uploadSingleFileResumable(file, folderId, accessToken);
    items.push(item);
  }
  return items;
}

export async function listGoogleDriveSignageFiles(
  accessToken: string
): Promise<DriveSignageFileEntry[]> {
  const query = encodeURIComponent(
    "trashed=false and mimeType!='application/vnd.google-apps.folder'"
  );
  const res = await fetch(
    `${DRIVE_FILES_ENDPOINT}?q=${query}&fields=files(id,name,mimeType,size,createdTime,thumbnailLink)&orderBy=createdTime desc&pageSize=60`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (res.status === 401 || res.status === 403) {
    throw new GoogleDriveAuthExpiredError();
  }
  if (!res.ok) {
    throw new Error(
      await parseDriveErrorMessage(
        res,
        'Gagal memuat daftar media dari Google Drive.'
      )
    );
  }

  const json = (await res.json()) as {
    files?: Array<{
      id?: string;
      name?: string;
      mimeType?: string;
      size?: string;
      createdTime?: string;
      thumbnailLink?: string;
    }>;
  };

  const out: DriveSignageFileEntry[] = [];
  for (const f of json.files || []) {
    if (!f.id || !f.name) continue;
    const mime = f.mimeType || '';
    const ext = getFileExt(f.name);
    const isMedia =
      mime.startsWith('image/') ||
      mime.startsWith('video/') ||
      ALLOWED_EXTENSIONS.has(ext);
    if (!isMedia) continue;

    out.push({
      fileId: f.id,
      name: f.name,
      mimeType: mime || 'application/octet-stream',
      type: inferMediaType(mime, f.name),
      sizeBytes: f.size ? Number(f.size) : null,
      createdTime: f.createdTime || '',
      thumbnailLink: f.thumbnailLink,
    });
  }
  return out;
}

export async function deleteGoogleDriveFile(
  fileId: string,
  accessToken: string
): Promise<void> {
  const cleanId = fileId.trim();
  if (!/^[a-zA-Z0-9_-]{10,120}$/.test(cleanId)) {
    throw new Error('ID file Google Drive tidak valid.');
  }

  const res = await fetch(
    `${DRIVE_FILES_ENDPOINT}/${encodeURIComponent(cleanId)}`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (res.status === 404) {
    return;
  }
  if (res.status === 401 || res.status === 403) {
    throw new GoogleDriveAuthExpiredError();
  }
  if (!res.ok) {
    throw new Error(
      await parseDriveErrorMessage(
        res,
        'Gagal menghapus file dari Google Drive.'
      )
    );
  }
}
