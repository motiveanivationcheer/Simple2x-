import {
  auth,
  firestoreDb,
  collection,
  addDoc,
  deleteDoc,
  doc,
} from '../firebase';

export type CloudinaryCategory =
  | 'profile-images'
  | 'coin-logos'
  | 'token-logos'
  | 'verification'
  | 'payment-proofs'
  | 'campaign-images'
  | 'product-images'
  | 'support-attachments';

export type CloudinaryFolder =
  | CloudinaryCategory
  | 'coin-logo'
  | 'token-logo'
  | 'profiles'
  | 'marketplace-images';

export interface UploadedCloudinaryAsset {
  secure_url: string;
  public_id: string;
  category: CloudinaryCategory;
  folder: string;
  format?: string;
  bytes?: number;
  width?: number;
  height?: number;
  created_at: string;
  firestoreDocId?: string;
}

export interface UploadProofOptions {
  onProgress?: (percent: number) => void;
  relatedId?: string;
}

const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const ALLOWED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp']);
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10MB

const CATEGORY_MAP: Record<string, CloudinaryCategory> = {
  'profile-images': 'profile-images',
  'intercooler/profile-images': 'profile-images',
  profiles: 'profile-images',
  'coin-logos': 'coin-logos',
  'token-logos': 'coin-logos',
  'coin-logo': 'coin-logos',
  'token-logo': 'coin-logos',
  'intercooler/coin-logos': 'coin-logos',
  verification: 'verification',
  'intercooler/verification': 'verification',
  'payment-proofs': 'payment-proofs',
  'intercooler/payment-proofs': 'payment-proofs',
  'campaign-images': 'campaign-images',
  'intercooler/campaign-images': 'campaign-images',
  'product-images': 'product-images',
  'intercooler/token-assets': 'product-images',
  'marketplace-images': 'product-images',
  'support-attachments': 'support-attachments',
  'intercooler/support-attachments': 'support-attachments',
};

export function normalizeCategory(input: CloudinaryFolder | string): CloudinaryCategory {
  return CATEGORY_MAP[String(input || '').trim().toLowerCase()] || 'coin-logos';
}

export function validateImageFile(file: File): void {
  if (!file) {
    throw new Error('Please select an image file to upload.');
  }
  const normalizedType = (file.type || '').toLowerCase();
  const ext = (file.name || '').split('.').pop()?.toLowerCase() || '';
  const hasAllowedExt = ALLOWED_EXTENSIONS.has(ext);

  if (normalizedType && !ALLOWED_IMAGE_TYPES.has(normalizedType)) {
    throw new Error(`Invalid file format (${normalizedType}). Only JPG, JPEG, PNG, and WEBP images are allowed.`);
  }
  if (!ALLOWED_IMAGE_TYPES.has(normalizedType) && !hasAllowedExt) {
    throw new Error('Only JPG, JPEG, PNG, and WEBP image files are allowed.');
  }
  if (file.size <= 0) {
    throw new Error('Selected file is empty.');
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error('Image file size must be 10MB or smaller.');
  }
}

async function getFirebaseAuthToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in before uploading images.');
  }
  return user.getIdToken();
}

const GENERIC_UPLOAD_ERROR = 'Image upload failed, please try again — SIMPLE 2X.';

export async function uploadCloudinaryAsset(
  file: File,
  folderOrCategory: CloudinaryFolder | string,
  options?: UploadProofOptions
): Promise<UploadedCloudinaryAsset> {
  validateImageFile(file);

  const token = await getFirebaseAuthToken();
  const category = normalizeCategory(folderOrCategory);

  const formData = new FormData();
  formData.append('file', file);
  formData.append('category', category);
  if (options?.relatedId) {
    formData.append('related_id', String(options.relatedId));
  }

  const uploadJson = await new Promise<any>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/image/upload', true);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && options?.onProgress) {
        const pct = Math.min(95, Math.round((event.loaded / event.total) * 95));
        options.onProgress(pct);
      }
    };

    xhr.onload = () => {
      let parsed: any = null;
      try {
        parsed = JSON.parse(xhr.responseText || '{}');
      } catch {
        parsed = null;
      }
      if (xhr.status >= 200 && xhr.status < 300 && parsed?.success && parsed?.url) {
        resolve(parsed);
        return;
      }
      reject(new Error(parsed?.error && !/cloudinary/i.test(parsed.error) ? parsed.error : GENERIC_UPLOAD_ERROR));
    };

    xhr.onerror = () => reject(new Error(GENERIC_UPLOAD_ERROR));
    xhr.ontimeout = () => reject(new Error(GENERIC_UPLOAD_ERROR));
    xhr.timeout = 60000;
    xhr.send(formData);
  });

  const secureUrl = String(uploadJson.url || uploadJson.secure_url);
  const publicId = String(uploadJson.public_id || uploadJson.id || '');
  const folder = String(uploadJson.folder || `intercooler/${category}`);
  const createdAt = uploadJson.created_at || new Date().toISOString();

  let firestoreDocId: string | undefined;
  const uid = auth.currentUser?.uid;
  if (uid && !secureUrl.startsWith('data:')) {
    try {
      const docRef = await addDoc(collection(firestoreDb, 'cloudinary_images'), {
        userId: uid,
        userEmail: auth.currentUser?.email || '',
        category,
        folder,
        publicId,
        secureUrl,
        format: String(uploadJson.format || '').toLowerCase(),
        bytes: Number(uploadJson.bytes || file.size),
        width: Number(uploadJson.width || 0),
        height: Number(uploadJson.height || 0),
        status: 'approved',
        relatedId: options?.relatedId || null,
        createdAt,
      });
      firestoreDocId = docRef.id;
    } catch {}
  }

  if (options?.onProgress) options.onProgress(100);

  return {
    secure_url: secureUrl,
    public_id: publicId,
    category,
    folder,
    format: uploadJson.format,
    bytes: uploadJson.bytes || file.size,
    width: uploadJson.width,
    height: uploadJson.height,
    created_at: createdAt,
    firestoreDocId,
  };
}

export async function deleteCloudinaryAsset(
  publicId: string,
  firestoreDocId?: string
): Promise<{ success: boolean; error?: string }> {
  if (!publicId) return { success: false, error: 'Missing image identifier.' };
  const token = await getFirebaseAuthToken();

  const res = await fetch('/api/cloudinary/delete', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ public_id: publicId }),
  });

  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || !data?.success) {
    return { success: false, error: 'Could not delete image.' };
  }

  if (firestoreDocId) {
    await deleteDoc(doc(firestoreDb, 'cloudinary_images', firestoreDocId)).catch(() => {});
  }

  return { success: true };
}

export async function uploadProof(
  file: File,
  folder: CloudinaryFolder | string,
  options?: UploadProofOptions
): Promise<string> {
  const asset = await uploadCloudinaryAsset(file, folder, options);
  return asset.secure_url;
}
