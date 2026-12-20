import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { withRetry } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

// Taking/choosing a photo, framing it in our own cropper (photo-picker.tsx) and uploading it.

export type Photo = { uri: string; width: number; height: number };
export type CropRect = { originX: number; originY: number; width: number; height: number };

export class CameraDeniedError extends Error {}

/** Matches the 2 MB file_size_limit on the avatars / covers / memories / receipts buckets. */
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

/** Opens the camera or the library. No system editor: framing happens in our cropper, the same on every platform. */
export async function takeOrChoose(source: 'camera' | 'library'): Promise<Photo | null> {
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
  if (source === 'camera') {
    const { granted } = await ImagePicker.requestCameraPermissionsAsync();
    if (!granted) throw new CameraDeniedError();
  }
  const result = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled) return null;
  const { uri, width, height } = result.assets[0];
  return { uri, width, height };
}

export async function rotatePhoto(photo: Photo): Promise<Photo> {
  const image = await ImageManipulator.manipulate(photo.uri).rotate(90).renderAsync();
  const { uri, width, height } = await image.saveAsync({ format: SaveFormat.JPEG, compress: 1 });
  return { uri, width, height };
}

/** Cuts the framed part out and scales it down to at most `maxWidth`, as a JPEG ready to upload. */
export async function cropPhoto(photo: Photo, rect: CropRect, maxWidth: number): Promise<string> {
  const crop = {
    originX: Math.max(0, Math.round(rect.originX)),
    originY: Math.max(0, Math.round(rect.originY)),
    width: Math.min(photo.width, Math.round(rect.width)),
    height: Math.min(photo.height, Math.round(rect.height)),
  };
  let ctx = ImageManipulator.manipulate(photo.uri).crop(crop);
  if (crop.width > maxWidth) ctx = ctx.resize({ width: maxWidth });
  const image = await ctx.renderAsync();
  // ~0.78 keeps a 1080 px photo around 150–350 KB: sharp on a phone, light on the free tier.
  return (await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.78 })).uri;
}

/** Uploads a cropped JPEG to <bucket>/<uid>/ and returns its public URL. */
export async function uploadPhoto(bucket: 'avatars' | 'covers' | 'memories', userId: string, uri: string) {
  const path = `${userId}/${Date.now()}.jpg`;
  await uploadJpeg(bucket, path, uri);
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

/**
 * A receipt photo: no cropper (receipts are long and the whole thing matters), just
 * scaled to a readable 1400 px and compressed harder if it's still over 2 MB.
 * Goes to the private `receipts` bucket as <eventId>/<time>.jpg; returns that path.
 */
export async function uploadReceipt(eventId: string, photo: Photo) {
  const width = Math.min(photo.width || 1400, 1400);
  let uri = '';
  for (const compress of [0.75, 0.55]) {
    const image = await ImageManipulator.manipulate(photo.uri).resize({ width }).renderAsync();
    uri = (await image.saveAsync({ format: SaveFormat.JPEG, compress })).uri;
    const size = (await (await fetch(uri)).blob()).size;
    if (size <= MAX_UPLOAD_BYTES) break;
  }
  const path = `${eventId}/${Date.now()}.jpg`;
  await uploadJpeg('receipts', path, uri);
  return path;
}

async function uploadJpeg(bucket: 'avatars' | 'covers' | 'memories' | 'receipts', path: string, uri: string) {
  const body = await (await fetch(uri)).arrayBuffer();
  // Same limit as the Storage buckets, checked here so the user gets a clear message without a round trip.
  if (body.byteLength > MAX_UPLOAD_BYTES) throw new Error('Payload too large');
  // Mobile data drops out; a couple of retries beat a failed form.
  await withRetry(async () => {
    const { error } = await supabase.storage
      .from(bucket)
      .upload(path, body, { contentType: 'image/jpeg', upsert: true, cacheControl: '31536000' });
    if (error) throw error;
  });
}
