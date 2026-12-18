import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Upload,
  Loader2,
  Plus,
  Trash2,
  Check,
  AlertCircle,
  Search,
  ChefHat,
  X,
  ImagePlus,
  RefreshCw,
} from 'lucide-react';
import { usePantry } from '../context/PantryContext';
import { apiScanKitchen } from '../lib/api';
import { daysUntilExpiry } from '../lib/ingredientMatch';
import { IMAGES } from '../lib/images';
import type {
  IngredientCategory,
  KitchenArea,
  KitchenItem,
  KitchenScanResponse,
  ScanResultItem,
} from '../types';

const AREAS: KitchenArea[] = ['Fridge', 'Freezer', 'Cupboard', 'Pantry'];
const CATEGORIES: IngredientCategory[] = [
  'Vegetables',
  'Fruit',
  'Meat & Fish',
  'Dairy',
  'Grains & Pasta',
  'Pantry & Spices',
  'Bakery',
  'Frozen',
  'Snacks',
  'Other',
];

interface PhotoDraft {
  mimeType: string;
  data: string;
  preview: string;
  sizeKb: number;
}

interface EditableScanItem extends ScanResultItem {
  selected: boolean;
  duplicateItem?: KitchenItem;
  action: 'add' | 'merge' | 'skip';
}

function estimateBase64Kb(base64: string): number {
  return Math.max(1, Math.round((base64.length * 0.75) / 1024));
}

function rawFileToBase64(file: File): Promise<PhotoDraft> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result);
      const commaIdx = result.indexOf(',');
      const data = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      resolve({
        mimeType: file.type || 'image/jpeg',
        data,
        preview: result,
        sizeKb: estimateBase64Kb(data),
      });
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

async function compressImageFile(
  file: File,
  maxDimension = 1024,
  quality = 0.78
): Promise<PhotoDraft> {
  const raw = await rawFileToBase64(file);
  if (file.size < 150 * 1024 && raw.mimeType === 'image/jpeg') {
    return raw;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const { naturalWidth: w, naturalHeight: h } = img;
      if (!w || !h) {
        resolve(raw);
        return;
      }
      const scale = Math.min(1, maxDimension / Math.max(w, h));
      const targetW = Math.max(1, Math.round(w * scale));
      const targetH = Math.max(1, Math.round(h * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(raw);
        return;
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const compressed = canvas.toDataURL('image/jpeg', quality);
      const commaIdx = compressed.indexOf(',');
      const data = commaIdx >= 0 ? compressed.slice(commaIdx + 1) : compressed;
      resolve({
        mimeType: 'image/jpeg',
        data,
        preview: compressed,
        sizeKb: estimateBase64Kb(data),
      });
    };
    img.onerror = () => resolve(raw);
    img.src = raw.preview;
  });
}

function expiryFromDays(days?: number): string | undefined {
  if (typeof days !== 'number' || Number.isNaN(days) || days <= 0) return undefined;
  const d = new Date();
  d.setDate(d.getDate() + Math.round(days));
  return d.toISOString().split('T')[0];
}

function findMatchingInventoryItem(name: string, inventory: KitchenItem[]): KitchenItem | undefined {
  const target = name.toLowerCase().trim();
  if (!target) return undefined;
  return inventory.find((item) => {
    const inv = item.name.toLowerCase().trim();
    return inv === target || inv.includes(target) || target.includes(inv);
  });
}

export function KitchenPage() {
  const {
    state,
    addKitchenItems,
    updateKitchenItem,
    removeKitchenItem,
    awardXp,
    setActivePage,
    pushToast,
  } = usePantry();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const mobileCameraInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [scanArea, setScanArea] = useState<KitchenArea>('Fridge');
  const [selectedPhotos, setSelectedPhotos] = useState<PhotoDraft[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanItems, setScanItems] = useState<EditableScanItem[]>([]);
  const [uncertainItems, setUncertainItems] = useState<KitchenScanResponse['uncertain_items']>([]);
  const [scanNotes, setScanNotes] = useState<string[]>([]);
  const [hasScanReview, setHasScanReview] = useState(false);
  const [lastAddedCount, setLastAddedCount] = useState<number | null>(null);

  // Live in-page webcam capture modal state
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  // Inventory list filters
  const [areaFilter, setAreaFilter] = useState<'All' | KitchenArea>('All');
  const [searchQuery, setSearchQuery] = useState('');

  // Manual add form
  const [newName, setNewName] = useState('');
  const [newQty, setNewQty] = useState('1');
  const [newUnit, setNewUnit] = useState('piece');
  const [newCategory, setNewCategory] = useState<IngredientCategory>('Vegetables');
  const [newArea, setNewArea] = useState<KitchenArea>('Fridge');
  const [newExpiry, setNewExpiry] = useState('');

  // Live timer during scanning
  useEffect(() => {
    if (!scanning) {
      setElapsedSec(0);
      return;
    }
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [scanning]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
    setCameraError(null);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const ingestFiles = useCallback(async (files: File[]) => {
    const imageFiles = files.filter((f) => f.type.startsWith('image/')).slice(0, 4);
    if (!imageFiles.length) return;
    try {
      const converted = await Promise.all(imageFiles.map((f) => compressImageFile(f)));
      setSelectedPhotos((prev) => [...prev, ...converted].slice(0, 4));
      setScanError(null);
      setLastAddedCount(null);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Could not load photograph.');
    }
  }, []);

  // Support pasting images directly from clipboard (Ctrl/Cmd+V)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = Array.from(e.clipboardData?.items || []);
      const files = items
        .filter((i) => i.type.startsWith('image/'))
        .map((i) => i.getAsFile())
        .filter((f): f is File => Boolean(f));
      if (files.length) {
        void ingestFiles(files);
        pushToast({ title: `Pasted ${files.length} photo`, description: 'Ready to identify ingredients.', tone: 'info' });
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [ingestFiles, pushToast]);

  const openLiveCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      mobileCameraInputRef.current?.click();
      return;
    }
    setCameraError(null);
    setCameraOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch {
      stopCamera();
      mobileCameraInputRef.current?.click();
    }
  };

  const captureFromWebcam = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const maxDim = 1024;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const compressed = canvas.toDataURL('image/jpeg', 0.8);
    const commaIdx = compressed.indexOf(',');
    const data = commaIdx >= 0 ? compressed.slice(commaIdx + 1) : compressed;
    setSelectedPhotos((prev) =>
      [...prev, { mimeType: 'image/jpeg', data, preview: compressed, sizeKb: estimateBase64Kb(data) }].slice(0, 4)
    );
    stopCamera();
    setScanError(null);
    pushToast({ title: 'Photo captured', description: 'Tap Identify Ingredients when ready.', tone: 'success' });
  };

  const handleLoadSampleFridge = async () => {
    try {
      const res = await fetch(IMAGES.fridgePreview);
      const blob = await res.blob();
      const file = new File([blob], 'sample-fridge.jpg', { type: 'image/jpeg' });
      const compressed = await compressImageFile(file);
      setSelectedPhotos([compressed]);
      setScanArea('Fridge');
      setScanError(null);
      setLastAddedCount(null);
    } catch {
      setScanError('Could not load sample fridge photo.');
    }
  };

  const handleRunScan = async () => {
    if (!selectedPhotos.length) return;
    setScanning(true);
    setScanError(null);
    setHasScanReview(false);
    setLastAddedCount(null);

    try {
      const existingNames = state.inventory.map((i) => i.name);
      const result = await apiScanKitchen(
        selectedPhotos.map((p) => ({ mimeType: p.mimeType, data: p.data })),
        scanArea,
        existingNames
      );

      const enriched: EditableScanItem[] = result.ingredients.map((ing) => {
        const dup = findMatchingInventoryItem(ing.name, state.inventory);
        return {
          ...ing,
          selected: true,
          duplicateItem: dup,
          action: dup ? 'merge' : 'add',
        };
      });

      setScanItems(enriched);
      setUncertainItems(result.uncertain_items);
      setScanNotes(result.notes);
      setHasScanReview(true);
      pushToast({
        title: 'Scan complete',
        description: `Found ${enriched.length} item(s)${result.uncertain_items.length ? ` and ${result.uncertain_items.length} to confirm` : ''}.`,
        tone: 'success',
      });
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Kitchen scan failed.');
    } finally {
      setScanning(false);
    }
  };

  const selectedCount = scanItems.filter((i) => i.selected && i.action !== 'skip').length;

  const confirmScannedIngredients = () => {
    const activeItems = scanItems.filter((i) => i.selected && i.action !== 'skip');
    if (!activeItems.length) {
      pushToast({ title: 'No items selected', description: 'Select at least one ingredient to save.', tone: 'info' });
      return;
    }

    const toAdd: KitchenItem[] = [];
    let updatedCount = 0;

    activeItems.forEach((ing, i) => {
      if (ing.action === 'merge' && ing.duplicateItem) {
        updateKitchenItem({
          ...ing.duplicateItem,
          quantity: ing.estimated_quantity || ing.duplicateItem.quantity,
          unit: ing.unit || ing.duplicateItem.unit,
          confidence: Math.max(ing.duplicateItem.confidence, ing.confidence),
          uncertain: false,
          expiryDate: expiryFromDays(ing.estimated_expiry_days) || ing.duplicateItem.expiryDate,
        });
        updatedCount += 1;
      } else {
        toAdd.push({
          id: `inv-${Date.now().toString(36)}-${i}`,
          name: ing.name,
          category: ing.category,
          area: scanArea,
          quantity: ing.estimated_quantity || '1',
          unit: ing.unit || 'piece',
          confidence: ing.confidence,
          uncertain: ing.confidence < 0.72,
          expiryDate: expiryFromDays(ing.estimated_expiry_days),
          notes: ing.is_prepared_dish ? 'Prepared dish' : undefined,
        });
      }
    });

    if (toAdd.length) addKitchenItems(toAdd);
    const totalSaved = toAdd.length + updatedCount;
    setLastAddedCount(totalSaved);
    awardXp(
      25,
      `Scanned ${toAdd.length} new & updated ${updatedCount} existing item(s)`
    );
    setScanItems([]);
    setUncertainItems([]);
    setScanNotes([]);
    setHasScanReview(false);
    setSelectedPhotos([]);
  };

  const addUncertainItem = (idx: number) => {
    const u = uncertainItems[idx];
    if (!u) return;
    addKitchenItems([
      {
        id: `inv-${Date.now().toString(36)}-u${idx}`,
        name: u.name,
        category: (CATEGORIES.includes(u.suggested_category as IngredientCategory)
          ? u.suggested_category
          : 'Other') as IngredientCategory,
        area: scanArea,
        quantity: u.estimated_quantity || '1',
        unit: u.unit || 'piece',
        confidence: 0.65,
        uncertain: false,
        notes: 'Confirmed by user after scan',
      },
    ]);
    setUncertainItems((prev) => prev.filter((_, i) => i !== idx));
    pushToast({ title: `Added ${u.name}`, tone: 'success' });
  };

  const handleManualAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    addKitchenItems([
      {
        id: `inv-${Date.now().toString(36)}`,
        name: newName.trim(),
        category: newCategory,
        area: newArea,
        quantity: newQty.trim() || '1',
        unit: newUnit.trim() || 'piece',
        confidence: 1,
        uncertain: false,
        expiryDate: newExpiry || undefined,
      },
    ]);
    setNewName('');
    setNewQty('1');
    setNewExpiry('');
    pushToast({ title: 'Ingredient added', description: `${newName.trim()} saved to ${newArea}.`, tone: 'success' });
  };

  const filteredInventory = useMemo(() => {
    return state.inventory.filter((item) => {
      if (areaFilter !== 'All' && item.area !== areaFilter) return false;
      if (searchQuery.trim() && !item.name.toLowerCase().includes(searchQuery.toLowerCase())) return false;
      return true;
    });
  }, [areaFilter, searchQuery, state.inventory]);

  const totalUploadKb = selectedPhotos.reduce((sum, p) => sum + p.sizeKb, 0);

  return (
    <div className="space-y-8">
      <section>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#1d1a39]">My Kitchen</h1>
        <p className="text-[15px] text-[#56526d] mt-1">
          Snap, drop, paste, or upload photos of your fridge, freezer, cupboards, or pantry. Duplicates are matched automatically before saving.
        </p>
      </section>

      {/* AI Kitchen Scanner Card */}
      <section className="rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#1d1a39]">AI Kitchen Scanner</h2>
            <p className="text-sm text-[#56526d] mt-0.5">
              Add up to 4 photos of your {scanArea.toLowerCase()} — auto-compressed for fast recognition.
            </p>
          </div>
          <div className="flex flex-wrap gap-1 rounded-lg bg-[#e5ede0] p-1">
            {AREAS.map((area) => (
              <button
                key={area}
                onClick={() => setScanArea(area)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  scanArea === area
                    ? 'bg-[#fcfbf6] text-[#1d1a39] shadow-sm'
                    : 'text-[#56526d] hover:text-[#1d1a39]'
                }`}
              >
                {area}
              </button>
            ))}
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            void ingestFiles(Array.from(e.target.files || []));
            e.target.value = '';
          }}
        />
        <input
          ref={mobileCameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            void ingestFiles(Array.from(e.target.files || []));
            e.target.value = '';
          }}
        />

        {/* Drag & Drop / Paste Zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            void ingestFiles(Array.from(e.dataTransfer.files || []));
          }}
          className={`rounded-2xl border-2 border-dashed p-5 sm:p-6 transition-colors ${
            isDragging
              ? 'border-[#2e5e3e] bg-[#e0ece2]'
              : 'border-[#d7e1ce] bg-[#f2f6ec]/70'
          }`}
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <ImagePlus className="h-6 w-6 text-[#2e5e3e] shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-[#1d1a39]">
                  {isDragging ? 'Drop photos here to scan' : 'Drag & drop photos, paste a screenshot, or pick from your device'}
                </p>
                <p className="text-xs text-[#56526d] mt-0.5">
                  Tip: Open shelves wide with good light for highest confidence and better quantity estimates.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void openLiveCamera()}
                className="inline-flex items-center gap-2 rounded-lg bg-[#2e5e3e] px-4 py-2 text-sm font-medium text-white hover:bg-[#234930] transition-colors whitespace-nowrap"
              >
                <Camera className="h-4 w-4" />
                Camera
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-lg border border-[#d7e1ce] bg-white px-4 py-2 text-sm font-medium text-[#1d1a39] hover:bg-[#f2f6ec] transition-colors whitespace-nowrap"
              >
                <Upload className="h-4 w-4" />
                Upload Photos
              </button>
            </div>
          </div>

          {selectedPhotos.length === 0 && !hasScanReview && (
            <div className="mt-4 pt-3 border-t border-[#d7e1ce]/80 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[#56526d]">No photo handy right now?</span>
              <button
                type="button"
                onClick={() => void handleLoadSampleFridge()}
                className="font-semibold text-[#2e5e3e] hover:underline"
              >
                Try with sample fridge photo
              </button>
            </div>
          )}
        </div>

        {/* Selected Photos Preview & Scan CTA */}
        {selectedPhotos.length > 0 && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {selectedPhotos.map((photo, idx) => (
                <div key={idx} className="relative h-28 rounded-xl overflow-hidden border border-[#d7e1ce] group">
                  <img
                    src={photo.preview}
                    alt={`Selected ${scanArea} photo ${idx + 1}`}
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute bottom-1.5 left-1.5 rounded bg-[#1d1a39]/75 px-1.5 py-0.5 text-[10px] font-medium text-white tabular-nums">
                    {photo.sizeKb} KB
                  </span>
                  <button
                    onClick={() => setSelectedPhotos((prev) => prev.filter((_, i) => i !== idx))}
                    aria-label="Remove photo"
                    className="absolute top-1.5 right-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-[#1d1a39]/75 text-white hover:bg-[#1d1a39]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[#56526d] tabular-nums">
                {selectedPhotos.length} of 4 photo(s) ready · {totalUploadKb} KB compressed total
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={scanning}
                  onClick={() => setSelectedPhotos([])}
                  className="rounded-lg border border-[#d7e1ce] bg-white px-3 py-2 text-xs font-medium text-[#56526d] hover:text-[#1d1a39] disabled:opacity-50"
                >
                  Clear photos
                </button>
                <button
                  type="button"
                  onClick={handleRunScan}
                  disabled={scanning}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#1d1a39] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#2c2854] disabled:opacity-70 transition-colors whitespace-nowrap"
                >
                  {scanning && <Loader2 className="h-4 w-4 animate-spin" />}
                  {scanning
                    ? `Scanning ${scanArea}... ${elapsedSec}s`
                    : `Identify Ingredients (${selectedPhotos.length})`}
                </button>
              </div>
            </div>

            {scanning && (
              <div className="rounded-xl bg-[#e5ede0] px-4 py-3 text-xs text-[#1d1a39] flex items-center justify-between gap-3">
                <span>
                  {elapsedSec < 4
                    ? `Sending ${selectedPhotos.length} photo(s) to vision scanner...`
                    : `Identifying ingredients, quantities, and expiry estimates for your ${scanArea}...`}
                </span>
                <span className="font-semibold tabular-nums shrink-0">{elapsedSec}s</span>
              </div>
            )}
          </div>
        )}

        {scanError && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#fbe9e7] px-4 py-3 text-sm text-[#7a231a]">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{scanError}</span>
            </div>
            {selectedPhotos.length > 0 && (
              <button
                type="button"
                onClick={handleRunScan}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-[#eabcb7] px-3 py-1.5 text-xs font-semibold text-[#7a231a] hover:bg-[#fcfbf6]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry scan
              </button>
            )}
          </div>
        )}

        {lastAddedCount !== null && !hasScanReview && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#e0ece2] px-4 py-3 text-sm text-[#1d1a39]">
            <span>Saved <strong>{lastAddedCount}</strong> scanned item(s) to your kitchen inventory.</span>
            <button
              type="button"
              onClick={() => setActivePage('recipes')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2e5e3e] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#234930]"
            >
              <ChefHat className="h-3.5 w-3.5" />
              Cook with these ingredients
            </button>
          </div>
        )}

        {/* Review Scan Results */}
        {hasScanReview && (
          <div className="border-t border-[#e5ede0] pt-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-semibold text-[#1d1a39]">
                  Review identified items ({selectedCount} selected of {scanItems.length})
                </h3>
                <p className="text-xs text-[#56526d]">
                  Edit names, quantities, units, categories, or merge duplicates before saving to your {scanArea}.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const allSelected = scanItems.every((i) => i.selected);
                    setScanItems((prev) => prev.map((i) => ({ ...i, selected: !allSelected })));
                  }}
                  className="rounded-lg border border-[#d7e1ce] bg-white px-3 py-2 text-xs font-medium text-[#56526d] hover:text-[#1d1a39]"
                >
                  {scanItems.every((i) => i.selected) ? 'Unselect all' : 'Select all'}
                </button>
                <button
                  type="button"
                  onClick={confirmScannedIngredients}
                  disabled={selectedCount === 0}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#2e5e3e] px-4 py-2 text-sm font-medium text-white hover:bg-[#234930] disabled:opacity-50"
                >
                  <Check className="h-4 w-4" />
                  Save {selectedCount} Item(s)
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#d7e1ce] text-xs font-semibold text-[#56526d]">
                  <tr>
                    <th className="py-2 pr-2 w-8">Use</th>
                    <th className="py-2 px-2">Ingredient</th>
                    <th className="py-2 px-2">Category</th>
                    <th className="py-2 px-2">Quantity</th>
                    <th className="py-2 px-2">Expiry</th>
                    <th className="py-2 px-2">Confidence</th>
                    <th className="py-2 pl-2">Inventory Match</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e5ede0]">
                  {scanItems.map((item, idx) => (
                    <tr key={idx} className={item.selected ? '' : 'opacity-50'}>
                      <td className="py-2.5 pr-2">
                        <input
                          type="checkbox"
                          checked={item.selected}
                          aria-label={`Include ${item.name}`}
                          onChange={(e) => {
                            const next = [...scanItems];
                            next[idx] = { ...next[idx], selected: e.target.checked };
                            setScanItems(next);
                          }}
                          className="h-4 w-4 accent-[#2e5e3e]"
                        />
                      </td>
                      <td className="py-2.5 px-2 min-w-[160px]">
                        <input
                          value={item.name}
                          onChange={(e) => {
                            const next = [...scanItems];
                            next[idx] = { ...next[idx], name: e.target.value };
                            setScanItems(next);
                          }}
                          className="w-full font-medium text-[#1d1a39] bg-transparent border-b border-transparent focus:border-[#2e5e3e] outline-none"
                        />
                        {item.is_prepared_dish && (
                          <span className="text-[11px] text-[#8a5a10]">Prepared dish</span>
                        )}
                      </td>
                      <td className="py-2.5 px-2">
                        <select
                          value={item.category}
                          onChange={(e) => {
                            const next = [...scanItems];
                            next[idx] = { ...next[idx], category: e.target.value as IngredientCategory };
                            setScanItems(next);
                          }}
                          className="h-8 rounded border border-[#e5ede0] bg-white px-1.5 text-xs text-[#56526d]"
                        >
                          {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                        </select>
                      </td>
                      <td className="py-2.5 px-2 whitespace-nowrap">
                        <div className="flex items-center gap-1 tabular-nums">
                          <input
                            value={item.estimated_quantity}
                            onChange={(e) => {
                              const next = [...scanItems];
                              next[idx] = { ...next[idx], estimated_quantity: e.target.value };
                              setScanItems(next);
                            }}
                            className="w-12 h-8 rounded border border-[#e5ede0] bg-white px-1.5 text-xs text-center"
                          />
                          <input
                            value={item.unit}
                            onChange={(e) => {
                              const next = [...scanItems];
                              next[idx] = { ...next[idx], unit: e.target.value };
                              setScanItems(next);
                            }}
                            className="w-20 h-8 rounded border border-[#e5ede0] bg-white px-1.5 text-xs"
                          />
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-xs text-[#56526d] tabular-nums whitespace-nowrap">
                        {item.estimated_expiry_days ? `~${item.estimated_expiry_days}d` : '—'}
                      </td>
                      <td className="py-2.5 px-2 text-xs tabular-nums">
                        <span className={item.confidence >= 0.85 ? 'text-[#2e5e3e] font-semibold' : 'text-[#8a5a10] font-semibold'}>
                          {Math.round(item.confidence * 100)}%
                        </span>
                      </td>
                      <td className="py-2.5 pl-2">
                        {item.duplicateItem ? (
                          <select
                            value={item.action}
                            onChange={(e) => {
                              const next = [...scanItems];
                              next[idx] = { ...next[idx], action: e.target.value as EditableScanItem['action'] };
                              setScanItems(next);
                            }}
                            className="h-8 rounded border border-[#e7cc74] bg-[#fbf3d5] px-1.5 text-xs font-medium text-[#8a5a10]"
                          >
                            <option value="merge">Update existing</option>
                            <option value="add">Add duplicate</option>
                            <option value="skip">Skip</option>
                          </select>
                        ) : (
                          <span className="text-xs text-[#2e5e3e]">New item</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {uncertainItems.length > 0 && (
              <div className="rounded-xl bg-[#fbf3d5] p-4 space-y-2.5">
                <p className="text-xs font-semibold text-[#8a5a10]">
                  Needs your confirmation ({uncertainItems.length})
                </p>
                <ul className="divide-y divide-[#ebd999]">
                  {uncertainItems.map((u, idx) => (
                    <li key={idx} className="py-2 flex items-center justify-between gap-4 text-sm">
                      <div>
                        <p className="font-medium text-[#1d1a39]">{u.name}</p>
                        <p className="text-xs text-[#56526d]">{u.reason}</p>
                      </div>
                      <button
                        onClick={() => addUncertainItem(idx)}
                        className="rounded-lg bg-[#fcfbf6] border border-[#d7e1ce] px-3 py-1.5 text-xs font-medium text-[#1d1a39] hover:bg-white shrink-0"
                      >
                        Confirm &amp; Add
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {scanNotes.length > 0 && (
              <p className="text-xs text-[#56526d]">
                Notes: {scanNotes.join(' · ')}
              </p>
            )}
          </div>
        )}
      </section>

      {/* Live Camera Capture Modal */}
      {cameraOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1d1a39]/70 p-4 backdrop-blur-xs"
          onClick={stopCamera}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#e5ede0]">
              <h3 className="font-display text-lg font-semibold text-[#1d1a39]">
                Capture {scanArea} photo
              </h3>
              <button
                onClick={stopCamera}
                aria-label="Close camera"
                className="p-1.5 rounded-lg text-[#56526d] hover:bg-[#e5ede0]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="relative bg-black aspect-[4/3]">
              <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
              {cameraError && (
                <div className="absolute inset-0 flex items-center justify-center bg-[#1d1a39]/80 text-white text-sm p-6 text-center">
                  {cameraError}
                </div>
              )}
            </div>
            <div className="p-4 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={stopCamera}
                className="rounded-lg border border-[#d7e1ce] bg-white px-4 py-2 text-sm font-medium text-[#56526d]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={captureFromWebcam}
                className="inline-flex items-center gap-2 rounded-lg bg-[#2e5e3e] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#234930]"
              >
                <Camera className="h-4 w-4" />
                Snap Photo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manual Quick Add */}
      <form
        onSubmit={handleManualAdd}
        className="rounded-2xl bg-[#e5ede0] p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end"
      >
        <div className="lg:col-span-3">
          <label className="block text-xs font-medium text-[#56526d] mb-1">Ingredient name</label>
          <input
            type="text"
            required
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="e.g., Fresh basil"
            className="h-10 w-full rounded-lg border border-[#d7e1ce] bg-[#fcfbf6] px-3 text-sm"
          />
        </div>
        <div className="lg:col-span-1">
          <label className="block text-xs font-medium text-[#56526d] mb-1">Qty</label>
          <input
            type="text"
            value={newQty}
            onChange={(e) => setNewQty(e.target.value)}
            className="h-10 w-full rounded-lg border border-[#d7e1ce] bg-[#fcfbf6] px-3 text-sm tabular-nums"
          />
        </div>
        <div className="lg:col-span-2">
          <label className="block text-xs font-medium text-[#56526d] mb-1">Unit</label>
          <input
            type="text"
            value={newUnit}
            onChange={(e) => setNewUnit(e.target.value)}
            className="h-10 w-full rounded-lg border border-[#d7e1ce] bg-[#fcfbf6] px-3 text-sm"
          />
        </div>
        <div className="lg:col-span-2">
          <label className="block text-xs font-medium text-[#56526d] mb-1">Category</label>
          <select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as IngredientCategory)}
            className="h-10 w-full rounded-lg border border-[#d7e1ce] bg-[#fcfbf6] px-2 text-sm"
          >
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div className="lg:col-span-1">
          <label className="block text-xs font-medium text-[#56526d] mb-1">Zone</label>
          <select
            value={newArea}
            onChange={(e) => setNewArea(e.target.value as KitchenArea)}
            className="h-10 w-full rounded-lg border border-[#d7e1ce] bg-[#fcfbf6] px-2 text-sm"
          >
            {AREAS.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </div>
        <div className="lg:col-span-2">
          <label className="block text-xs font-medium text-[#56526d] mb-1">Expiry (optional)</label>
          <input
            type="date"
            value={newExpiry}
            onChange={(e) => setNewExpiry(e.target.value)}
            className="h-10 w-full rounded-lg border border-[#d7e1ce] bg-[#fcfbf6] px-2 text-sm tabular-nums"
          />
        </div>
        <div className="lg:col-span-1">
          <button
            type="submit"
            className="h-10 w-full inline-flex items-center justify-center gap-1 rounded-lg bg-[#2e5e3e] px-3 text-sm font-medium text-white hover:bg-[#234930] transition-colors"
          >
            <Plus className="h-4 w-4" />
            Add
          </button>
        </div>
      </form>

      {/* Editable Inventory List */}
      <section className="rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-wrap gap-1 rounded-lg bg-[#e5ede0] p-1">
            {(['All', ...AREAS] as const).map((zone) => (
              <button
                key={zone}
                onClick={() => setAreaFilter(zone)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  areaFilter === zone ? 'bg-[#fcfbf6] text-[#1d1a39] shadow-sm' : 'text-[#56526d] hover:text-[#1d1a39]'
                }`}
              >
                {zone}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#78748f]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ingredients..."
              className="h-10 w-full rounded-lg border border-[#d7e1ce] bg-white pl-9 pr-3 text-sm"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#d7e1ce] text-xs font-semibold text-[#56526d]">
              <tr>
                <th className="py-2.5 pr-4">Ingredient</th>
                <th className="py-2.5 px-3">Zone</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3">Quantity</th>
                <th className="py-2.5 px-3">Expiry</th>
                <th className="py-2.5 pl-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e5ede0]">
              {filteredInventory.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-sm text-[#78748f]">
                    No ingredients match your current filter. Scan a shelf or add an item above.
                  </td>
                </tr>
              ) : (
                filteredInventory.map((item) => {
                  const days = daysUntilExpiry(item.expiryDate);
                  return (
                    <tr key={item.id} className="hover:bg-[#f2f6ec]/50 transition-colors">
                      <td className="py-3 pr-4">
                        <div className="font-medium text-[#1d1a39]">{item.name}</div>
                        {item.uncertain && (
                          <button
                            onClick={() => updateKitchenItem({ ...item, uncertain: false, confidence: 1 })}
                            className="text-[11px] font-medium text-[#8a5a10] hover:underline"
                          >
                            Unconfirmed scan · Click to confirm
                          </button>
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs text-[#56526d]">{item.area}</td>
                      <td className="py-3 px-3 text-xs text-[#56526d]">{item.category}</td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-1.5 tabular-nums">
                          <input
                            aria-label={`Quantity for ${item.name}`}
                            value={item.quantity}
                            onChange={(e) => updateKitchenItem({ ...item, quantity: e.target.value })}
                            className="w-14 rounded border border-transparent hover:border-[#d7e1ce] focus:border-[#2e5e3e] bg-transparent px-1 py-0.5 text-sm outline-none"
                          />
                          <span className="text-xs text-[#56526d]">{item.unit}</span>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-xs tabular-nums">
                        {days === null ? (
                          <span className="text-[#78748f]">—</span>
                        ) : days <= 2 ? (
                          <span className="font-semibold text-[#a33226]">
                            {days <= 0 ? 'Use today' : `In ${days}d`}
                          </span>
                        ) : days <= 5 ? (
                          <span className="font-medium text-[#8a5a10]">In {days}d</span>
                        ) : (
                          <span className="text-[#2e5e3e]">In {days}d</span>
                        )}
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <button
                          onClick={() => removeKitchenItem(item.id)}
                          aria-label={`Remove ${item.name}`}
                          className="p-1.5 rounded-lg text-[#78748f] hover:bg-[#fbe9e7] hover:text-[#a33226] transition-colors"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
