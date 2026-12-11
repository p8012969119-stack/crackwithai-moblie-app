import { NativeModules, Platform, Share } from 'react-native';

export interface DownloadCodeResult {
  savedToDevice: boolean;
  fileName: string;
  locationLabel: string;
  uri?: string;
}

const sanitizeFileName = (rawName: string, fallbackExt = 'txt'): string => {
  const cleaned = String(rawName || '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!cleaned) {
    return `crackwithai_code.${fallbackExt}`;
  }
  return cleaned.includes('.') ? cleaned : `${cleaned}.${fallbackExt}`;
};

export async function shareCodeSnippet(fileName: string, code: string): Promise<void> {
  await Share.share({
    title: fileName,
    message: code,
  });
}

export async function downloadCodeFile(params: {
  code: string;
  fileName: string;
  mimeType?: string;
  fallbackExt?: string;
}): Promise<DownloadCodeResult> {
  const safeName = sanitizeFileName(params.fileName, params.fallbackExt || 'txt');
  const mimeType = params.mimeType || 'text/plain';
  const fileDownloadModule = NativeModules?.FileDownload;

  if (Platform.OS === 'android' && fileDownloadModule?.saveToDownloads) {
    const res = await fileDownloadModule.saveToDownloads(safeName, params.code, mimeType);
    if (res?.success) {
      return {
        savedToDevice: true,
        fileName: res.fileName || safeName,
        locationLabel: res.path || `Downloads/CrackWithAI/${safeName}`,
        uri: res.uri,
      };
    }
  }

  await Share.share({
    title: safeName,
    message: params.code,
  });

  return {
    savedToDevice: false,
    fileName: safeName,
    locationLabel: 'Shared via system sheet',
  };
}

export async function downloadImageAsset(params: {
  imageUrl: string;
  fileName?: string;
  mimeType?: string;
}): Promise<DownloadCodeResult> {
  const safeName = sanitizeFileName(params.fileName || `crackwithai_${Date.now()}.jpg`, 'jpg');
  const mimeType = params.mimeType || 'image/jpeg';
  const fileDownloadModule = NativeModules?.FileDownload;

  if (Platform.OS === 'android' && fileDownloadModule?.saveImageToDownloads) {
    const res = await fileDownloadModule.saveImageToDownloads(params.imageUrl, safeName, mimeType);
    if (res?.success) {
      return {
        savedToDevice: true,
        fileName: res.fileName || safeName,
        locationLabel: res.path || `Pictures/CrackWithAI/${safeName}`,
        uri: res.uri,
      };
    }
  }

  await Share.share({
    title: safeName,
    url: params.imageUrl,
    message: params.imageUrl,
  });

  return {
    savedToDevice: false,
    fileName: safeName,
    locationLabel: 'Shared via system sheet',
  };
}
