import {
  buildSignageDriveUrl,
  ensureGoogleDriveFilePublic,
  GoogleDriveAuthExpiredError,
} from './googleDriveSignageService';

const DRIVE_FO_FOLDER_NAME = 'Aston Inn Mataram - Struk BBM';
const DRIVE_FILES_ENDPOINT = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_ENDPOINT = 'https://www.googleapis.com/upload/drive/v3/files';

const ALLOWED_RECEIPT_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
]);

const ALLOWED_RECEIPT_EXTS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.heic',
  '.heif',
]);

const MAX_RECEIPT_BYTES = 25 * 1024 * 1024;

export interface UploadedFuelReceiptResult {
  fileId: string;
  fileName: string;
  previewUrl: string;
}

async function parseDriveErrorMessage(
  res: Response,
  fallback: string
): Promise<string> {
  try {
    const data = (await res.json()) as {
      error?: { message?: string };
    };
    if (data?.error?.message) {
      return data.error.message;
    }
  } catch {
    // Ignore non-JSON error
  }
  return fallback;
}

function getFileExt(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx).toLowerCase() : '';
}

function validateReceiptFile(file: File): void {
  if (file.size > MAX_RECEIPT_BYTES) {
    throw new Error('Ukuran foto struk maksimal 25 MB.');
  }
  const ext = getFileExt(file.name || '');
  const mimeOk = !file.type || ALLOWED_RECEIPT_MIMES.has(file.type.toLowerCase());
  const extOk = !ext || ALLOWED_RECEIPT_EXTS.has(ext);
  if (!mimeOk && !extOk) {
    throw new Error('Format file harus berupa foto (JPG, PNG, WEBP, atau HEIC).');
  }
}

async function ensureFoReceiptFolder(accessToken: string): Promise<string> {
  const query = encodeURIComponent(
    `mimeType='application/vnd.google-apps.folder' and name='${DRIVE_FO_FOLDER_NAME}' and trashed=false`
  );
  const searchRes = await fetch(
    `${DRIVE_FILES_ENDPOINT}?q=${query}&fields=files(id,name)&pageSize=5`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (searchRes.status === 401 || searchRes.status === 403) {
    throw new GoogleDriveAuthExpiredError();
  }
  if (!searchRes.ok) {
    throw new Error(
      await parseDriveErrorMessage(
        searchRes,
        'Gagal membuka folder struk BBM di Google Drive.'
      )
    );
  }
  const searchJson = (await searchRes.json()) as {
    files?: Array<{ id?: string }>;
  };
  const existingId = searchJson.files?.[0]?.id;
  if (existingId) return existingId;

  const createRes = await fetch(`${DRIVE_FILES_ENDPOINT}?fields=id`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
    },
    body: JSON.stringify({
      name: DRIVE_FO_FOLDER_NAME,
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
        'Gagal membuat folder Struk BBM di Google Drive.'
      )
    );
  }
  const created = (await createRes.json()) as { id?: string };
  if (!created.id) {
    throw new Error('Google Drive tidak mengembalikan ID folder struk BBM.');
  }
  return created.id;
}

export async function uploadFuelReceiptToGoogleDrive(
  file: File,
  accessToken: string,
  meta?: { vehicleName?: string }
): Promise<UploadedFuelReceiptResult> {
  validateReceiptFile(file);
  const folderId = await ensureFoReceiptFolder(accessToken);

  const mimeType = file.type || 'image/jpeg';
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const prefix = meta?.vehicleName
    ? meta.vehicleName.replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 24)
    : 'BBM';
  const safeName = `Struk-${prefix}-${stamp}-${file.name || 'receipt.jpg'}`.slice(
    0,
    140
  );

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
        'Gagal memulai upload foto struk BBM ke Google Drive.'
      )
    );
  }
  const uploadUrl = initRes.headers.get('Location');
  if (!uploadUrl) {
    throw new Error('Google Drive tidak memberikan URL upload resumable.');
  }

  const uploadRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': mimeType },
    body: file,
  });
  if (uploadRes.status === 401 || uploadRes.status === 403) {
    throw new GoogleDriveAuthExpiredError();
  }
  if (!uploadRes.ok) {
    throw new Error(
      await parseDriveErrorMessage(
        uploadRes,
        'Gagal mengunggah foto struk BBM ke Google Drive.'
      )
    );
  }

  const uploaded = (await uploadRes.json()) as {
    id?: string;
    name?: string;
  };
  if (!uploaded.id) {
    throw new Error('Upload struk berhasil tetapi ID file tidak ditemukan.');
  }

  await ensureGoogleDriveFilePublic(uploaded.id, accessToken);

  return {
    fileId: uploaded.id,
    fileName: (uploaded.name || safeName).slice(0, 140),
    previewUrl: buildSignageDriveUrl(uploaded.id),
  };
}
