import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Upload,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Image as ImageIcon,
  FileText,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export interface CloudinaryUploadedAsset {
  url: string;
  viewUrl: string;
  publicId?: string;
  format?: string;
  bytes?: number;
  resourceType?: 'image' | 'raw';
  fileName?: string;
}

interface CloudinaryEvidenceUploaderProps {
  category:
    | 'task-evidence'
    | 'payment-proofs'
    | 'verification'
    | 'support-attachments'
    | 'campaign-images'
    | 'task-instructions'
    | 'task-documents';
  relatedId?: string;
  submissionId?: string;
  label?: string;
  helperText?: string;
  currentUrl?: string;
  currentViewUrl?: string;
  allowCamera?: boolean;
  allowDocuments?: boolean;
  multi?: boolean;
  buttonText?: string;
  onUploaded: (asset: CloudinaryUploadedAsset) => void;
  onClear?: () => void;
}

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const ALLOWED_IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp']);
const ALLOWED_DOC_TYPES = new Set([
  'application/pdf',
  'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);
const ALLOWED_DOC_EXTS = new Set(['pdf', 'txt', 'doc', 'docx']);

export const CloudinaryEvidenceUploader: React.FC<CloudinaryEvidenceUploaderProps> = ({
  category,
  relatedId,
  submissionId,
  label = 'Upload Screenshot Evidence',
  helperText,
  currentUrl,
  currentViewUrl,
  allowCamera = true,
  allowDocuments = false,
  multi = false,
  buttonText,
  onUploaded,
  onClear,
}) => {
  const { authFetch, firebaseUser } = useAuth();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);

  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [uploadedInfo, setUploadedInfo] = useState<{
    viewUrl: string;
    publicId?: string;
    format?: string;
    bytes?: number;
    resourceType?: 'image' | 'raw';
    fileName?: string;
  } | null>(
    currentViewUrl || currentUrl
      ? {
          viewUrl: currentViewUrl || currentUrl || '',
          resourceType: category === 'task-documents' ? 'raw' : 'image',
        }
      : null
  );

  // Sync external clears (e.g., after form reset or switching tasks)
  useEffect(() => {
    if (!currentUrl && !currentViewUrl && !multi) {
      setUploadedInfo(null);
      setProgress(0);
      setError(null);
    }
  }, [currentUrl, currentViewUrl, multi]);

  const effectiveAllowDocs = allowDocuments || category === 'task-documents';
  const acceptAttr =
    category === 'task-documents'
      ? '.pdf,.doc,.docx,.txt,application/pdf,text/plain,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      : effectiveAllowDocs
        ? 'image/jpeg,image/png,image/webp,.pdf,.doc,.docx,.txt,application/pdf,text/plain,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : 'image/jpeg,image/png,image/webp';

  const resolvedHelper =
    helperText ||
    (category === 'task-documents'
      ? 'PDF, DOC, DOCX, or TXT up to 10MB via signed Cloudinary upload.'
      : effectiveAllowDocs
        ? 'JPG, PNG, WEBP images or PDF, DOC, DOCX, TXT documents (max 10MB).'
        : 'JPG, PNG, or WEBP up to 10MB via signed Cloudinary upload.');

  const uploadViaXhr = (
    url: string,
    formData: FormData,
    headers?: Record<string, string>
  ): Promise<any> => {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', url, true);
      xhr.timeout = 45000;
      if (headers) {
        for (const [k, v] of Object.entries(headers)) {
          xhr.setRequestHeader(k, v);
        }
      }
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && ev.total > 0) {
          const pct = Math.min(94, Math.max(5, Math.round((ev.loaded / ev.total) * 90)));
          setProgress(pct);
        }
      };
      xhr.onload = () => {
        let parsed: any = {};
        try {
          parsed = JSON.parse(xhr.responseText || '{}');
        } catch {}
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(parsed);
        } else {
          reject(new Error(parsed?.error?.message || parsed?.error || `Upload failed (${xhr.status})`));
        }
      };
      xhr.ontimeout = () => reject(new Error('Upload timed out. Check your connection and try again.'));
      xhr.onerror = () => reject(new Error('Network error while uploading file.'));
      xhr.send(formData);
    });
  };

  const handleFile = async (file: File | undefined, sourceMode: 'gallery' | 'camera') => {
    if (!file) return;
    setError(null);

    if (file.size <= 0) {
      setError('Selected file is empty.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setError('File exceeds 10MB limit. Choose a smaller file.');
      return;
    }
    const mime = String(file.type || '').toLowerCase();
    const ext = String(file.name.split('.').pop() || '').toLowerCase();
    const isImg = ALLOWED_IMAGE_TYPES.has(mime) || ALLOWED_IMAGE_EXTS.has(ext);
    const isDoc = effectiveAllowDocs && (ALLOWED_DOC_TYPES.has(mime) || ALLOWED_DOC_EXTS.has(ext));

    if (!isImg && !isDoc) {
      setError(
        effectiveAllowDocs
          ? 'Only JPG, JPEG, PNG, WEBP images or PDF, DOC, DOCX, TXT documents are supported.'
          : 'Only JPG, JPEG, PNG, and WEBP images are supported.'
      );
      return;
    }

    if (!firebaseUser) {
      setError('Please sign in to upload verified files.');
      return;
    }

    setUploading(true);
    setProgress(4);

    try {
      const signRes = await authFetch('/api/cloudinary/sign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: file.name,
          fileType: file.type || (isDoc ? 'application/octet-stream' : `image/${ext || 'png'}`),
          fileSize: file.size,
          category,
          allowDocuments: effectiveAllowDocs,
        }),
      });
      const signData = await signRes.json().catch(() => ({}));

      if (signRes.ok && signData?.signed && signData?.upload_url) {
        const resourceType: 'image' | 'raw' = signData.resource_type === 'raw' ? 'raw' : 'image';
        const cloudFd = new FormData();
        cloudFd.append('file', file);
        cloudFd.append('api_key', String(signData.api_key));
        cloudFd.append('timestamp', String(signData.timestamp));
        cloudFd.append('signature', String(signData.signature));
        cloudFd.append('folder', String(signData.folder));

        const cloudJson = await uploadViaXhr(String(signData.upload_url), cloudFd);
        setProgress(96);

        const recordRes = await authFetch('/api/cloudinary/record', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            public_id: cloudJson.public_id,
            secure_url: cloudJson.secure_url,
            format: cloudJson.format || ext,
            bytes: cloudJson.bytes || file.size,
            width: cloudJson.width || 0,
            height: cloudJson.height || 0,
            category,
            related_id: relatedId || undefined,
            submission_id: submissionId || undefined,
            keep_existing: multi || category === 'task-documents',
            source_mode: sourceMode === 'camera' ? 'cloudinary_camera' : 'cloudinary_signed',
          }),
        });
        const recordJson = await recordRes.json().catch(() => ({}));
        if (!recordRes.ok || !recordJson?.success) {
          throw new Error(recordJson?.error || 'Could not save uploaded file record.');
        }

        const asset: CloudinaryUploadedAsset = {
          url: recordJson.url || `/api/image/${recordJson.image?.id}`,
          viewUrl: recordJson.view_url || recordJson.url,
          publicId: cloudJson.public_id,
          format: cloudJson.format || ext,
          bytes: Number(cloudJson.bytes || file.size),
          resourceType,
          fileName: file.name,
        };
        setProgress(100);
        if (!multi) {
          setUploadedInfo({
            viewUrl: asset.viewUrl,
            publicId: asset.publicId,
            format: asset.format,
            bytes: asset.bytes,
            resourceType,
            fileName: file.name,
          });
        } else {
          setUploadedInfo(null);
          setProgress(0);
        }
        onUploaded(asset);
        return;
      }

      if (signRes.status === 503) {
        throw new Error(
          signData?.error ||
            'Cloudinary server signing credentials are not configured yet (CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET).'
        );
      }

      // Authenticated server-proxied Cloudinary upload fallback
      const token = await firebaseUser.getIdToken();
      const proxyFd = new FormData();
      proxyFd.append('file', file);
      proxyFd.append('category', category);
      if (effectiveAllowDocs) proxyFd.append('allowDocuments', 'true');
      if (multi || category === 'task-documents') proxyFd.append('multi', 'true');
      if (relatedId) proxyFd.append('related_id', relatedId);
      if (submissionId) proxyFd.append('submission_id', submissionId);
      proxyFd.append('source_mode', sourceMode === 'camera' ? 'cloudinary_camera' : 'cloudinary_signed');

      const proxyJson = await uploadViaXhr('/api/image/upload', proxyFd, {
        Authorization: `Bearer ${token}`,
      });
      setProgress(100);
      const resourceType: 'image' | 'raw' = isDoc ? 'raw' : 'image';
      const asset: CloudinaryUploadedAsset = {
        url: proxyJson.url,
        viewUrl: proxyJson.view_url || proxyJson.url,
        publicId: proxyJson.public_id,
        format: proxyJson.format || ext,
        bytes: Number(proxyJson.bytes || file.size),
        resourceType,
        fileName: file.name,
      };
      if (!multi) {
        setUploadedInfo({
          viewUrl: asset.viewUrl,
          publicId: asset.publicId,
          format: asset.format,
          bytes: asset.bytes,
          resourceType,
          fileName: file.name,
        });
      } else {
        setUploadedInfo(null);
        setProgress(0);
      }
      onUploaded(asset);
    } catch (err: any) {
      setError(err?.message || 'Upload failed. Please try again.');
      setProgress(0);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
      if (cameraRef.current) cameraRef.current.value = '';
    }
  };

  const handleReplace = async () => {
    setError(null);
    if (uploadedInfo?.publicId && firebaseUser) {
      await authFetch('/api/cloudinary/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          public_id: uploadedInfo.publicId,
          resource_type: uploadedInfo.resourceType || 'image',
        }),
      }).catch(() => {});
    }
    setUploadedInfo(null);
    setProgress(0);
    onClear?.();
  };

  const previewSrc = multi ? '' : uploadedInfo?.viewUrl || currentViewUrl || currentUrl || '';
  const isDocPreview =
    uploadedInfo?.resourceType === 'raw' ||
    category === 'task-documents' ||
    ['pdf', 'txt', 'doc', 'docx'].includes(String(uploadedInfo?.format || '').toLowerCase());

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="block text-xs font-semibold text-slate-300">{label}</label>
        {previewSrc && !uploading && (
          <span className="text-[11px] font-semibold text-emerald-400 inline-flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Verified Upload
          </span>
        )}
      </div>

      <p className="text-[11px] text-slate-400">{resolvedHelper}</p>

      <input
        ref={fileRef}
        type="file"
        accept={acceptAttr}
        onChange={(e) => handleFile(e.target.files?.[0], 'gallery')}
        className="hidden"
      />
      {allowCamera && category !== 'task-documents' && (
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={(e) => handleFile(e.target.files?.[0], 'camera')}
          className="hidden"
        />
      )}

      {!previewSrc ? (
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
            className="px-3.5 py-2 rounded-lg border border-slate-700 bg-[#070B14] hover:border-[#D4AF37]/60 text-xs font-semibold text-slate-200 inline-flex items-center gap-2 disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5 text-[#FDE68A]" />
            <span>
              {uploading
                ? `Uploading ${progress}%`
                : buttonText ||
                  (category === 'task-documents'
                    ? 'Choose Document (PDF/DOC/TXT)'
                    : 'Choose from Device / Gallery')}
            </span>
          </button>

          {allowCamera && category !== 'task-documents' && (
            <button
              type="button"
              disabled={uploading}
              onClick={() => cameraRef.current?.click()}
              className="px-3.5 py-2 rounded-lg border border-slate-700 bg-[#070B14] hover:border-[#38BDF8]/60 text-xs font-semibold text-slate-200 inline-flex items-center gap-2 disabled:opacity-50"
            >
              <Camera className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span>Take Photo</span>
            </button>
          )}
        </div>
      ) : (
        <div className="p-3 rounded-xl bg-[#070B14] border border-slate-800 space-y-2.5">
          <div className="flex items-start gap-3">
            {isDocPreview ? (
              <div className="w-16 h-16 rounded-lg border border-slate-700 bg-slate-900 flex flex-col items-center justify-center shrink-0 text-[#FDE68A]">
                <FileText className="w-6 h-6" />
                <span className="text-[9px] font-mono uppercase mt-0.5">{uploadedInfo?.format || 'DOC'}</span>
              </div>
            ) : (
              <img
                src={previewSrc}
                alt="Uploaded asset preview"
                className="w-24 h-20 rounded-lg border border-slate-700 object-cover shrink-0 bg-slate-900"
              />
            )}
            <div className="flex-1 min-w-0 space-y-1.5">
              <p className="text-xs font-semibold text-white flex items-center gap-1.5 truncate">
                {isDocPreview ? (
                  <FileText className="w-3.5 h-3.5 text-[#FDE68A] shrink-0" />
                ) : (
                  <ImageIcon className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                )}
                <span className="truncate">{uploadedInfo?.fileName || (isDocPreview ? 'Document Ready' : 'Image Ready')}</span>
              </p>
              {uploadedInfo?.bytes ? (
                <p className="text-[11px] font-mono text-slate-400">
                  {String(uploadedInfo.format || (isDocPreview ? 'DOC' : 'IMG')).toUpperCase()} ·{' '}
                  {Math.max(1, Math.round(uploadedInfo.bytes / 1024))} KB
                </p>
              ) : (
                <p className="text-[11px] text-slate-400">Signed Cloudinary asset active</p>
              )}
              <div className="flex flex-wrap gap-2 pt-0.5">
                <button
                  type="button"
                  disabled={uploading}
                  onClick={handleReplace}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-700 hover:border-amber-400/60 text-[11px] font-semibold text-slate-200 inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>{isDocPreview ? 'Replace Document' : 'Replace Image'}</span>
                </button>
                <a
                  href={previewSrc}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-700 hover:border-sky-400/60 text-[11px] font-semibold text-sky-300 inline-flex items-center gap-1"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Open</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {uploading && (
        <div className="space-y-1">
          <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[#2563EB] to-[#D4AF37] transition-all duration-200"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="text-[11px] font-mono text-slate-400">Uploading signed asset: {progress}%</p>
        </div>
      )}

      {error && (
        <div className="p-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-200 text-[11px] flex items-start gap-2">
          <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
};
