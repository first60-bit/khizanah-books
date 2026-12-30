import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Image as ImageIcon,
  Lock,
  ScanBarcode,
  Search,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { CATEGORY_CATALOG, getCategoryMeta } from '../data/deweyCatalog';
import { classifyBook, findDuplicateBooks } from '../engine/classifier';
import {
  askAiToReadCover,
  getCoverScanStrategy,
  hasGeminiKey,
  scanCoverOnDeviceAndCatalog,
  type AiClassificationHint,
  type CoverScanResult,
  type FieldConfidenceMap,
} from '../engine/coverScanner';
import { CoverCropper } from './CoverCropper';
import {
  compressCoverImage,
  loadImageFromFile,
  pickCoverColor,
  prepareCoverForScan,
  type PreparedCoverScan,
} from '../utils/coverImage';
import { validateIsbnInput } from '../utils/isbn';
import type {
  Book,
  ClassificationMode,
  ExternalBookResult,
  PlacementRule,
  ReadingStatus,
  Shelf,
} from '../types';

function formatCatalogSource(item: ExternalBookResult): string {
  if (item.source === 'merged' || (item.sources && item.sources.length > 1)) {
    return 'Google Books + Open Library';
  }
  if (item.source === 'open_library') return 'Open Library';
  return 'Google Books';
}

interface AddBookModalProps {
  open: boolean;
  onClose: () => void;
  shelves: Shelf[];
  books: Book[];
  rules: PlacementRule[];
  defaultClassificationMode: ClassificationMode;
  editingBook?: Book | null;
  initialScanMode?: boolean;
  onOpenAiSettings?: () => void;
  onSaveBook: (
    bookData: Omit<Book, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    editingId?: string,
    newRule?: Omit<PlacementRule, 'id' | 'ownerId' | 'createdAt'>
  ) => Promise<void>;
}

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<Array<{ rawValue: string }>>;
}

export const AddBookModal: React.FC<AddBookModalProps> = ({
  open,
  onClose,
  shelves,
  books,
  rules,
  defaultClassificationMode,
  editingBook,
  initialScanMode = false,
  onOpenAiSettings,
  onSaveBook,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<ExternalBookResult[]>([]);
  const [searchMessage, setSearchMessage] = useState('');
  const [scanningBarcode, setScanningBarcode] = useState(false);
  const [barcodeEngineHint, setBarcodeEngineHint] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const barcodeIntervalRef = useRef<number | null>(null);
  const zxingControlsRef = useRef<{ stop: () => void } | null>(null);
  const cameraScanInputRef = useRef<HTMLInputElement | null>(null);
  const galleryScanInputRef = useRef<HTMLInputElement | null>(null);

  // 3-layer Cover Scan state
  const [cropperImage, setCropperImage] = useState<HTMLImageElement | null>(null);
  const [preparedCover, setPreparedCover] = useState<PreparedCoverScan | null>(null);
  const [coverScanning, setCoverScanning] = useState(false);
  const [scanStage, setScanStage] = useState('');
  const [scanPercent, setScanPercent] = useState(0);
  const [scanEngineUsed, setScanEngineUsed] = useState<'gemini' | 'ocr' | null>(null);
  const [scanDurationMs, setScanDurationMs] = useState<number | null>(null);
  const [localConfidence, setLocalConfidence] = useState<'high' | 'medium' | 'low' | null>(null);
  const [catalogMerged, setCatalogMerged] = useState(false);
  const [needsAiOffer, setNeedsAiOffer] = useState(false);
  const [scanNotice, setScanNotice] = useState('');
  const [capturedThumbUrl, setCapturedThumbUrl] = useState('');
  const [officialCoverUrl, setOfficialCoverUrl] = useState('');
  const [catalogMatches, setCatalogMatches] = useState<ExternalBookResult[]>([]);
  const [aiHint, setAiHint] = useState<AiClassificationHint | undefined>(undefined);
  const [fieldConfidence, setFieldConfidence] = useState<FieldConfidenceMap | undefined>(undefined);
  const [showMatches, setShowMatches] = useState(false);

  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [editor, setEditor] = useState('');
  const [edition, setEdition] = useState('');
  const [volumeCount, setVolumeCount] = useState('1');
  const [publisher, setPublisher] = useState('');
  const [publishedYear, setPublishedYear] = useState('');
  const [pageCount, setPageCount] = useState('');
  const [isbn, setIsbn] = useState('');
  const [description, setDescription] = useState('');
  const [externalCategories, setExternalCategories] = useState<string[]>([]);
  const [coverUrl, setCoverUrl] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [readingStatus, setReadingStatus] = useState<ReadingStatus>('want_to_read');
  const [wishlistStore, setWishlistStore] = useState('');
  const [wishlistPrice, setWishlistPrice] = useState('');
  const [wishlistUrl, setWishlistUrl] = useState('');

  const [mode, setMode] = useState<ClassificationMode>(defaultClassificationMode);
  const [manualCategoryKey, setManualCategoryKey] = useState('general');
  const [deweyInput, setDeweyInput] = useState('');
  const [overrideShelf, setOverrideShelf] = useState(false);
  const [selectedShelfId, setSelectedShelfId] = useState('');
  const [locationNote, setLocationNote] = useState('');
  const [rememberAuthorRule, setRememberAuthorRule] = useState(false);
  const [confirmDuplicate, setConfirmDuplicate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const geminiReady = open ? hasGeminiKey() : false;
  const scanStrategy = open ? getCoverScanStrategy() : 'layered_on_demand';
  const isbnValidation = useMemo(() => validateIsbnInput(isbn), [isbn]);

  const stopBarcodeScanner = () => {
    if (barcodeIntervalRef.current !== null) {
      window.clearInterval(barcodeIntervalRef.current);
      barcodeIntervalRef.current = null;
    }
    if (zxingControlsRef.current) {
      try {
        zxingControlsRef.current.stop();
      } catch {
        // ignore stop errors
      }
      zxingControlsRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScanningBarcode(false);
    setBarcodeEngineHint('');
  };

  useEffect(() => () => stopBarcodeScanner(), []);

  useEffect(() => {
    if (!open) {
      stopBarcodeScanner();
      return;
    }

    setSearchTerm('');
    setSearchResults([]);
    setSearchMessage('');
    setFormError('');
    setRememberAuthorRule(false);
    setConfirmDuplicate(false);
    setCropperImage(null);
    setPreparedCover(null);
    setCoverScanning(false);
    setScanStage('');
    setScanPercent(0);
    setScanEngineUsed(null);
    setScanDurationMs(null);
    setLocalConfidence(null);
    setCatalogMerged(false);
    setNeedsAiOffer(false);
    setScanNotice('');
    setCapturedThumbUrl('');
    setOfficialCoverUrl('');
    setCatalogMatches([]);
    setAiHint(undefined);
    setFieldConfidence(undefined);
    setShowMatches(false);

    if (editingBook) {
      setTitle(editingBook.title);
      setAuthor(editingBook.author);
      setEditor(editingBook.editor || '');
      setEdition(editingBook.edition || '');
      setVolumeCount(String(Math.max(1, Math.round(editingBook.volumeCount || 1))));
      setPublisher(editingBook.publisher);
      setPublishedYear(editingBook.publishedYear ? String(editingBook.publishedYear) : '');
      setPageCount(editingBook.pageCount ? String(editingBook.pageCount) : '');
      setIsbn(editingBook.isbn);
      setDescription(editingBook.description);
      setExternalCategories([]);
      setCoverUrl(editingBook.coverUrl);
      setTagsText((editingBook.tags || []).join('، '));
      setReadingStatus(editingBook.readingStatus);
      setWishlistStore(editingBook.wishlistStore || '');
      setWishlistPrice(editingBook.wishlistPrice ? String(editingBook.wishlistPrice) : '');
      setWishlistUrl(editingBook.wishlistUrl || '');
      setMode(editingBook.classificationMode);
      setManualCategoryKey(editingBook.categoryKey || 'general');
      setDeweyInput(editingBook.deweyCode || '');
      setOverrideShelf(editingBook.placementLocked);
      setSelectedShelfId(editingBook.shelfId || '');
      setLocationNote(editingBook.locationNote || '');
    } else {
      setTitle('');
      setAuthor('');
      setEditor('');
      setEdition('');
      setVolumeCount('1');
      setPublisher('');
      setPublishedYear('');
      setPageCount('');
      setIsbn('');
      setDescription('');
      setExternalCategories([]);
      setCoverUrl('');
      setTagsText('');
      setReadingStatus('want_to_read');
      setWishlistStore('');
      setWishlistPrice('');
      setWishlistUrl('');
      setMode(defaultClassificationMode);
      setManualCategoryKey('general');
      setDeweyInput('');
      setOverrideShelf(false);
      setSelectedShelfId(shelves[0]?.id || '');
      setLocationNote('');

      if (initialScanMode) {
        window.setTimeout(() => {
          document.getElementById('cover-scan-hero-card')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }, 80);
      }
    }
  }, [open, editingBook, defaultClassificationMode, shelves, initialScanMode]);

  const parsedTags = useMemo(
    () =>
      tagsText
        .split(/[،,]/)
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 15),
    [tagsText]
  );

  const parsedVolumeCount = useMemo(() => {
    const num = Number(volumeCount);
    return Number.isFinite(num) && num >= 1 ? Math.min(500, Math.round(num)) : 1;
  }, [volumeCount]);

  const duplicateMatches = useMemo(() => {
    if (editingBook) return [];
    if (!title.trim() && !isbn.trim()) return [];
    return findDuplicateBooks({ title, author, isbn }, books);
  }, [editingBook, title, author, isbn, books]);

  useEffect(() => {
    setConfirmDuplicate(false);
  }, [title, author, isbn]);

  const suggestion = useMemo(
    () =>
      classifyBook({
        title,
        author,
        description,
        categories: externalCategories,
        tags: parsedTags,
        volumeCount: parsedVolumeCount,
        deweyOverride: deweyInput.trim() || undefined,
        aiHint,
        mode,
        shelves,
        books,
        rules,
        excludeBookId: editingBook?.id,
      }),
    [title, author, description, externalCategories, parsedTags, parsedVolumeCount, deweyInput, aiHint, mode, shelves, books, rules, editingBook]
  );

  const effectiveShelfId =
    readingStatus === 'wishlist'
      ? ''
      : overrideShelf || mode === 'manual'
      ? selectedShelfId || suggestion.shelfId
      : suggestion.shelfId;

  const effectiveShelf = shelves.find((s) => s.id === effectiveShelfId);

  const applyScanResult = (result: CoverScanResult) => {
    setScanEngineUsed(result.engine);
    setScanDurationMs(result.durationMs ?? null);
    setLocalConfidence(result.localConfidence ?? null);
    setCatalogMerged(Boolean(result.catalogMerged));
    setNeedsAiOffer(Boolean(result.needsAiOffer));
    setCapturedThumbUrl(result.capturedThumbUrl);
    setOfficialCoverUrl(result.officialCoverUrl);
    setCatalogMatches(result.catalogMatches);
    setAiHint(result.aiHint);
    setFieldConfidence(result.fieldConfidence);

    const m = result.merged;
    if (m.title) setTitle(m.title);
    if (m.author) setAuthor(m.author);
    if (m.editor) setEditor(m.editor);
    if (m.edition) setEdition(m.edition);
    if (m.volumeCount && m.volumeCount > 0) setVolumeCount(String(Math.min(500, Math.round(m.volumeCount))));
    if (m.publisher) setPublisher(m.publisher);
    if (m.publishedYear > 0) setPublishedYear(String(m.publishedYear));
    if (m.pageCount > 0) setPageCount(String(m.pageCount));
    if (m.isbn) setIsbn(m.isbn);
    if (m.description) setDescription(m.description);
    if (m.categories.length > 0) setExternalCategories(m.categories);
    if (m.tags.length > 0) setTagsText(m.tags.join('، '));
    if (result.aiHint?.deweyCode) setDeweyInput(result.aiHint.deweyCode);

    setCoverUrl(result.officialCoverUrl || result.capturedThumbUrl);
    setOverrideShelf(false);

    if (result.fallbackNotice) {
      setScanNotice(result.fallbackNotice);
    } else if (!m.title) {
      setScanNotice('لم نتمكن من قراءة عنوان واضح من الصورة — جرّب إعادة القصّ أو اطلب من الذكاء قراءة الغلاف.');
    } else {
      setScanNotice(
        result.engine === 'gemini'
          ? result.catalogMerged
            ? 'قرأ الذكاء الغلاف ودمج بياناته من Google Books و Open Library — راجع قبل الإضافة.'
            : 'قرأ الذكاء الغلاف وعبّأ البيانات وحدّد الرف المقترح — راجع قبل الإضافة.'
          : 'تمت قراءة الغلاف وجلب بياناته — راجع البيانات قبل الحفظ.'
      );
    }
  };

  const handleCoverScanFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setFormError('');
    setScanNotice('');
    setScanEngineUsed(null);
    setLocalConfidence(null);
    setCatalogMerged(false);
    setNeedsAiOffer(false);
    setCatalogMatches([]);
    setShowMatches(false);

    try {
      const img = await loadImageFromFile(file);
      setCropperImage(img);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'تعذّر فتح صورة الغلاف.');
    }
  };

  const handleCropConfirm = async (canvas: HTMLCanvasElement) => {
    setCropperImage(null);
    setCoverScanning(true);
    setScanNotice('');
    setFormError('');
    setScanPercent(10);
    setScanStage('تحضير صورة الغلاف المقصوصة على جهازك...');

    try {
      const prepared = await prepareCoverForScan(canvas);
      setPreparedCover(prepared);
      setCapturedThumbUrl(prepared.thumbDataUrl);
      setCoverUrl((curr) => curr || prepared.thumbDataUrl);

      const useAiDirectly = getCoverScanStrategy() === 'ai_first' && hasGeminiKey();
      const result = useAiDirectly
        ? await askAiToReadCover(prepared, (msg, pct) => {
            setScanStage(msg);
            setScanPercent(pct);
          })
        : await scanCoverOnDeviceAndCatalog(prepared, (msg, pct) => {
            setScanStage(msg);
            setScanPercent(pct);
          });

      applyScanResult(result);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'تعذّر تحليل صورة الغلاف. حاول بصورة أوضح أو أدخل البيانات يدوياً.'
      );
    } finally {
      setCoverScanning(false);
    }
  };

  const handleAskAiForCover = async () => {
    if (!preparedCover) return;
    if (!hasGeminiKey()) {
      setScanNotice(
        'لتفعيل «اسأل الذكاء أن يقرأ الغلاف»، أضف مفتاح Gemini المجاني من صفحة «الحفظ والمزامنة» أولاً.'
      );
      return;
    }

    setCoverScanning(true);
    setFormError('');
    setScanNotice('');
    setScanPercent(20);
    setScanStage('الطبقة 3: تجهيز الغلاف المقصوص للتحليل الذكي...');

    try {
      const result = await askAiToReadCover(preparedCover, (msg, pct) => {
        setScanStage(msg);
        setScanPercent(pct);
      });
      applyScanResult(result);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'تعذّر تحليل الغلاف بالذكاء الاصطناعي حالياً.'
      );
    } finally {
      setCoverScanning(false);
    }
  };

  const applyCatalogMatch = (item: ExternalBookResult) => {
    setTitle(item.title || title);
    setAuthor(item.author || author);
    setPublisher(item.publisher || publisher);
    if (item.publishedYear > 0) setPublishedYear(String(item.publishedYear));
    if (item.pageCount > 0) setPageCount(String(item.pageCount));
    if (item.isbn) setIsbn(item.isbn);
    if (item.description) setDescription(item.description);
    setExternalCategories(item.categories || []);
    if (item.coverUrl) {
      setOfficialCoverUrl(item.coverUrl);
      setCoverUrl(item.coverUrl);
    }
    setCatalogMerged(item.source === 'merged' || Boolean(item.sources && item.sources.length > 1));
    setShowMatches(false);
    setScanNotice(`تم تحديث البيانات من الطبعة المختارة (${formatCatalogSource(item)}).`);
  };

  const handleOnlineSearch = async (queryOverride?: string) => {
    const q = (queryOverride ?? searchTerm).trim();
    if (q.length < 2) return;

    const isbnCheck = validateIsbnInput(q);
    if (isbnCheck.isIsbnAttempt && !isbnCheck.valid) {
      setSearchResults([]);
      setSearchMessage(isbnCheck.error || 'رقم ISBN غير صحيح.');
      return;
    }

    setSearching(true);
    setSearchMessage('');
    try {
      if (isbnCheck.valid) {
        const res = await fetch(`/api/books/isbn/${encodeURIComponent(isbnCheck.normalized)}`);
        const data = await res.json();
        if (!res.ok) {
          setSearchResults([]);
          setSearchMessage(String(data?.error || 'رقم ISBN غير صالح.'));
          return;
        }
        if (data?.result) {
          const item = data.result as ExternalBookResult;
          setSearchResults([item]);
          setSearchMessage(`تم التحقق من ${isbnCheck.format} وجلب النتيجة من ${formatCatalogSource(item)}.`);
          return;
        }
        setSearchResults([]);
        setSearchMessage('رقم ISBN صحيح، لكن لم يُعثر عليه في الفهرسين — يمكنك إدخال البيانات يدوياً.');
        return;
      }

      const res = await fetch(`/api/books/search?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      const items = Array.isArray(data?.results) ? (data.results as ExternalBookResult[]) : [];
      setSearchResults(items);
      if (items.length === 0) {
        setSearchMessage('لم نعثر على نتائج مطابقة — يمكنك إدخال البيانات يدوياً بالأسفل.');
      }
    } catch {
      setSearchMessage('تعذّر البحث الإلكتروني حالياً — يمكنك إضافة الكتاب يدوياً.');
    } finally {
      setSearching(false);
    }
  };

  const applyExternalResult = (item: ExternalBookResult) => {
    setTitle(item.title || '');
    setAuthor(item.author || '');
    setPublisher(item.publisher || '');
    setPublishedYear(item.publishedYear ? String(item.publishedYear) : '');
    setPageCount(item.pageCount ? String(item.pageCount) : '');
    setIsbn(item.isbn || '');
    setDescription(item.description || '');
    setExternalCategories(item.categories || []);
    setCoverUrl(item.coverUrl || '');
    setOfficialCoverUrl(item.coverUrl || '');
    setCatalogMerged(item.source === 'merged' || Boolean(item.sources && item.sources.length > 1));
    setSearchResults([]);
    setSearchMessage(`تم جلب البيانات (${formatCatalogSource(item)}) وتصنيف الكتاب آلياً بالأسفل.`);
  };

  const handleDetectedBarcode = (rawCode: string) => {
    const check = validateIsbnInput(rawCode);
    if (!check.valid) return false;
    stopBarcodeScanner();
    setSearchTerm(check.normalized);
    setIsbn(check.normalized);
    setSearchMessage(`تم مسح ${check.format}: ${check.normalized} — جارٍ الجلب من الفهرسين...`);
    void handleOnlineSearch(check.normalized);
    return true;
  };

  const startBarcodeScan = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setSearchMessage(
        'المتصفح لا يتيح الوصول إلى الكاميرا هنا. اكتب رقم الـ ISBN في خانة البحث أو صوّر الغلاف بالأعلى.'
      );
      return;
    }

    const win = window as unknown as {
      BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike;
    };

    setSearchMessage('');
    setScanningBarcode(true);

    // Path A: Native BarcodeDetector (Chrome / Edge / Android)
    if (win.BarcodeDetector) {
      try {
        setBarcodeEngineHint('وجّه الكاميرا نحو باركود الكتاب (EAN-13 / ISBN)');
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        const detector = new win.BarcodeDetector({
          formats: ['ean_13', 'ean_8', 'upc_a'],
        });
        barcodeIntervalRef.current = window.setInterval(async () => {
          if (!videoRef.current || !streamRef.current) {
            stopBarcodeScanner();
            return;
          }
          try {
            const codes = await detector.detect(videoRef.current);
            for (const c of codes) {
              if (c.rawValue && handleDetectedBarcode(c.rawValue)) {
                return;
              }
            }
          } catch {
            // ignore transient frame error
          }
        }, 400);
        return;
      } catch {
        stopBarcodeScanner();
        setSearchMessage('تعذّر الوصول إلى الكاميرا. تأكد من منح الإذن أو اكتب رقم ISBN يدوياً.');
        return;
      }
    }

    // Path B: Lazy-loaded ZXing fallback for iOS Safari, Firefox & Desktop Safari
    try {
      setBarcodeEngineHint('تجهيز قارئ الباركود العالمي (يعمل على iPhone وSafari)...');
      const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
        import('@zxing/browser'),
        import('@zxing/library'),
      ]);

      if (!videoRef.current) {
        stopBarcodeScanner();
        return;
      }

      const hints = new Map();
      hints.set(DecodeHintType.POSSIBLE_FORMATS, [
        BarcodeFormat.EAN_13,
        BarcodeFormat.EAN_8,
        BarcodeFormat.UPC_A,
      ]);
      const reader = new BrowserMultiFormatReader(hints);
      setBarcodeEngineHint('وجّه الكاميرا نحو باركود الكتاب (EAN-13 / ISBN)');

      const controls = await reader.decodeFromConstraints(
        { video: { facingMode: { ideal: 'environment' } } },
        videoRef.current,
        (result) => {
          if (result) {
            handleDetectedBarcode(result.getText());
          }
        }
      );
      zxingControlsRef.current = controls;
    } catch {
      stopBarcodeScanner();
      setSearchMessage('تعذّر تشغيل الكاميرا لمسح الباركود. تأكد من منح الإذن أو اكتب رقم ISBN يدوياً.');
    }
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressCoverImage(file);
      setCoverUrl(compressed);
      setCapturedThumbUrl(compressed);
      setFormError('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'تعذّر رفع صورة الغلاف');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setFormError('يرجى إدخال عنوان الكتاب أو تصوير الغلاف أولاً.');
      return;
    }

    if (!editingBook && duplicateMatches.length > 0 && !confirmDuplicate) {
      setFormError('يبدو أن هذا الكتاب موجود مسبقاً في مكتبتك — فعّل خيار «إضافة كنسخة أخرى في المكتبة» للمتابعة.');
      return;
    }

    setSaving(true);
    setFormError('');

    const isManuallyPinned = mode === 'manual' || overrideShelf;
    const catKey = mode === 'manual' ? manualCategoryKey : suggestion.categoryKey;
    const catMeta = getCategoryMeta(catKey);
    const finalDewey =
      (mode === 'manual' ? deweyInput.trim() : deweyInput.trim() || suggestion.deweyCode) ||
      catMeta.defaultDewey;

    const shelfColor = effectiveShelf?.color || catMeta.color;
    const parsedPages = Number(pageCount) > 0 ? Math.min(50000, Math.round(Number(pageCount))) : 0;
    const safeCurrentPage = parsedPages > 0
      ? Math.min(parsedPages, editingBook?.currentPage || 0)
      : editingBook?.currentPage || 0;

    const maxPosOnTarget = books
      .filter(
        (b) =>
          b.shelfId === effectiveShelfId &&
          b.readingStatus !== 'wishlist' &&
          b.id !== editingBook?.id
      )
      .reduce((max, b) => Math.max(max, Math.round(b.positionInShelf || 0)), 0);

    const position =
      readingStatus === 'wishlist'
        ? 0
        : isManuallyPinned && effectiveShelfId !== suggestion.shelfId
        ? maxPosOnTarget + 1
        : suggestion.positionInShelf;

    const payload: Omit<Book, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> = {
      title: title.trim().slice(0, 250),
      author: author.trim().slice(0, 200),
      editor: editor.trim().slice(0, 200),
      publisher: publisher.trim().slice(0, 160),
      edition: edition.trim().slice(0, 80),
      volumeCount: parsedVolumeCount,
      publishedYear: Number(publishedYear) > 0 ? Math.min(2100, Math.round(Number(publishedYear))) : 0,
      pageCount: parsedPages,
      currentPage: safeCurrentPage,
      isbn: isbn.trim().slice(0, 32),
      description: description.trim().slice(0, 3000),
      coverUrl: coverUrl.slice(0, 120000),
      coverColor: editingBook?.coverColor || pickCoverColor(title.trim(), shelfColor),
      categoryKey: catKey,
      categoryLabel: catMeta.label,
      deweyCode: finalDewey.slice(0, 20),
      classificationMode: mode,
      classificationReason: isManuallyPinned
        ? `تم التثبيت يدوياً في «${effectiveShelf?.name || 'رف مخصّص'}»`
        : suggestion.reason.slice(0, 280),
      classificationConfidence: isManuallyPinned ? 100 : suggestion.confidence,
      shelfId: effectiveShelfId,
      locationNote: locationNote.trim().slice(0, 200),
      positionInShelf: position,
      placementLocked: isManuallyPinned,
      readingStatus,
      rating: editingBook?.rating || 0,
      tags: parsedTags,
      loanedTo: editingBook?.loanedTo || '',
      loanDate: editingBook?.loanDate || '',
      wishlistStore: wishlistStore.trim().slice(0, 120),
      wishlistPrice: Number(wishlistPrice) > 0 ? Number(wishlistPrice) : 0,
      wishlistUrl: wishlistUrl.trim().slice(0, 500),
      notes: editingBook?.notes || '',
    };

    const newRule =
      isManuallyPinned &&
      rememberAuthorRule &&
      author.trim() &&
      effectiveShelfId &&
      readingStatus !== 'wishlist'
        ? {
            matchType: 'author' as const,
            matchValue: author.trim().slice(0, 120),
            targetShelfId: effectiveShelfId,
          }
        : undefined;

    try {
      await onSaveBook(payload, editingBook?.id, newRule);
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'تعذّر حفظ الكتاب.');
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  const bestCatalogMatch = catalogMatches[0] || null;
  const catalogBadgeText = bestCatalogMatch
    ? formatCatalogSource(bestCatalogMatch)
    : 'لم يطابق في الفهرسين';

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="add-book-title">
      <div className="modal">
        <div className="modal-header">
          <h3 className="modal-title" id="add-book-title">
            {editingBook ? 'تعديل بيانات الكتاب' : 'إضافة كتاب جديد'}
          </h3>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="إغلاق"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            {/* Hero 3-Layer Cover Scanner Card */}
            {!editingBook && (
              <div className="cover-scan-hero" id="cover-scan-hero-card">
                <div className="cover-scan-top">
                  <div>
                    <div className="cover-scan-title">
                      <Sparkles size={17} />
                      <span>تصوير الغلاف (3 طبقات خصوصية)</span>
                    </div>
                    <p className="cover-scan-desc">
                      قصّ الغلاف وقراءة محلية على جهازك أولاً، ثم مقابلة Google Books و Open Library، والذكاء الاصطناعي بطلبك فقط.
                    </p>
                  </div>
                  <span className={`engine-badge ${geminiReady && scanStrategy === 'ai_first' ? 'ai' : ''}`}>
                    {geminiReady && scanStrategy === 'ai_first'
                      ? 'ذكاء مباشر (حسب اختيارك)'
                      : 'محلي أولاً + ذكاء عند الطلب'}
                  </span>
                </div>

                {cropperImage ? (
                  <CoverCropper
                    image={cropperImage}
                    confirmLabel={
                      geminiReady && scanStrategy === 'ai_first'
                        ? 'قصّ وقراءة بالذكاء'
                        : 'قصّ وقراءة على الجهاز'
                    }
                    onConfirm={(canvas) => void handleCropConfirm(canvas)}
                    onCancel={() => setCropperImage(null)}
                  />
                ) : (
                  <div className="cover-scan-actions">
                    <input
                      ref={cameraScanInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={(e) => void handleCoverScanFile(e)}
                      style={{ display: 'none' }}
                    />
                    <input
                      ref={galleryScanInputRef}
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleCoverScanFile(e)}
                      style={{ display: 'none' }}
                    />

                    <button
                      type="button"
                      className="btn btn-primary"
                      id="scan-cover-camera-btn"
                      disabled={coverScanning}
                      onClick={() => cameraScanInputRef.current?.click()}
                    >
                      <Camera size={17} />
                      <span>تصوير الغلاف وقصّه</span>
                    </button>

                    <button
                      type="button"
                      className="btn btn-secondary"
                      id="scan-cover-gallery-btn"
                      disabled={coverScanning}
                      onClick={() => galleryScanInputRef.current?.click()}
                    >
                      <ImageIcon size={16} />
                      <span>اختيار صورة غلاف</span>
                    </button>

                    {!geminiReady && onOpenAiSettings && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => {
                          onClose();
                          onOpenAiSettings();
                        }}
                      >
                        إضافة مفتاح الذكاء (اختياري)
                      </button>
                    )}
                  </div>
                )}

                {coverScanning && (
                  <div className="scan-progress-wrap" role="status" aria-live="polite">
                    <div className="scan-progress-meta">
                      <span>{scanStage || 'جارٍ تحليل صورة الغلاف...'}</span>
                      <span className="mono">{scanPercent}%</span>
                    </div>
                    <div className="scan-progress-bar">
                      <div
                        className="scan-progress-fill"
                        style={{ width: `${Math.max(8, scanPercent)}%` }}
                      />
                    </div>
                  </div>
                )}

                {!coverScanning && !cropperImage && (scanNotice || capturedThumbUrl) && (
                  <div className="scan-result-strip">
                    {capturedThumbUrl && (
                      <img
                        src={coverUrl || capturedThumbUrl}
                        alt="معاينة الغلاف"
                        className="scan-result-thumb"
                      />
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      {scanEngineUsed && (
                        <div className="layer-badges">
                          <span className={`layer-badge ${scanEngineUsed === 'gemini' || localConfidence === 'high' ? 'ok' : ''}`}>
                            {scanEngineUsed === 'gemini'
                              ? 'طبقة 3: قراءة ذكية بطلبك'
                              : 'طبقة 1: قراءة محلية على الجهاز'}
                            {scanDurationMs ? ` • ${(scanDurationMs / 1000).toFixed(1)} ث` : ''}
                          </span>
                          <span className={`layer-badge ${catalogMerged ? 'merged' : bestCatalogMatch ? 'ok' : ''}`}>
                            طبقة 2: {catalogBadgeText}
                          </span>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: '2px 8px' }}
                            onClick={() => cameraScanInputRef.current?.click()}
                          >
                            <Camera size={13} />
                            إعادة تصوير
                          </button>
                        </div>
                      )}
                      {scanNotice && (
                        <div style={{ fontSize: '0.84rem', fontWeight: 600, color: scanEngineUsed === 'gemini' ? 'var(--accent-primary)' : 'var(--ink-primary)' }}>
                          {scanNotice}
                        </div>
                      )}

                      {/* Explicit Layer 3 on-demand AI trigger */}
                      {preparedCover && scanEngineUsed !== 'gemini' && (
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                          <button
                            type="button"
                            id="ask-ai-cover-btn"
                            className={`btn btn-sm ${needsAiOffer ? 'btn-brass' : 'btn-secondary'}`}
                            onClick={() => void handleAskAiForCover()}
                          >
                            <Sparkles size={14} />
                            <span>اسأل الذكاء أن يقرأ الغلاف</span>
                          </button>
                          {!geminiReady && onOpenAiSettings && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => {
                                onClose();
                                onOpenAiSettings();
                              }}
                            >
                              تفعيل المفتاح المجاني
                            </button>
                          )}
                        </div>
                      )}

                      {capturedThumbUrl && officialCoverUrl && (
                        <div className="cover-choice-pills">
                          <button
                            type="button"
                            className={`chip ${coverUrl === capturedThumbUrl ? 'active' : ''}`}
                            onClick={() => setCoverUrl(capturedThumbUrl)}
                          >
                            صورتي المقصوصة
                          </button>
                          <button
                            type="button"
                            className={`chip ${coverUrl === officialCoverUrl ? 'active' : ''}`}
                            onClick={() => setCoverUrl(officialCoverUrl)}
                          >
                            الغلاف الرسمي
                          </button>
                        </div>
                      )}
                      {catalogMatches.length > 1 && (
                        <div style={{ marginTop: 6 }}>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: '2px 6px' }}
                            onClick={() => setShowMatches(!showMatches)}
                          >
                            {showMatches
                              ? 'إخفاء الطبعات الأخرى'
                              : `تبديل الطبعة المطابقة (${catalogMatches.length})`}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {showMatches && catalogMatches.length > 1 && (
                  <div className="search-results-box" style={{ marginTop: 8 }}>
                    {catalogMatches.map((item, idx) => (
                      <button
                        key={`match-${item.isbn}-${idx}`}
                        type="button"
                        className="search-result-item"
                        onClick={() => applyCatalogMatch(item)}
                      >
                        {item.coverUrl ? (
                          <img
                            src={item.coverUrl}
                            alt=""
                            style={{ width: 34, height: 50, objectFit: 'cover', borderRadius: 4, flexShrink: 0 }}
                          />
                        ) : (
                          <div style={{ width: 34, height: 50, background: 'var(--accent-primary)', borderRadius: 4, flexShrink: 0 }} />
                        )}
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: '0.85rem' }}>{item.title}</div>
                          <div style={{ fontSize: '0.76rem', color: 'var(--ink-secondary)' }}>
                            {item.author || 'غير مذكور'}
                            {item.publisher ? ` • ${item.publisher}` : ''}
                            {item.publishedYear ? ` (${item.publishedYear})` : ''}
                          </div>
                          <div style={{ fontSize: '0.7rem', color: 'var(--accent-primary)', marginTop: 2 }}>
                            {formatCatalogSource(item)}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Secondary Search, ISBN Checksum & Universal Barcode Scanner */}
            {!editingBook && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <input
                    id="online-book-search"
                    type="text"
                    className="input"
                    style={{ flex: 1, minWidth: 180 }}
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleOnlineSearch();
                      }
                    }}
                    placeholder="أو ابحث نصياً بالاسم أو رقم ISBN..."
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void handleOnlineSearch()}
                    disabled={searching}
                  >
                    <Search size={15} />
                    {searching ? 'بحث...' : 'بحث'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    id="scan-barcode-btn"
                    onClick={scanningBarcode ? stopBarcodeScanner : () => void startBarcodeScan()}
                  >
                    <ScanBarcode size={15} />
                    {scanningBarcode ? 'إيقاف' : 'مسح ISBN'}
                  </button>
                </div>

                {scanningBarcode && (
                  <div className="scanner-box">
                    <video ref={videoRef} playsInline muted />
                    <div className="scanner-reticle" />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm scanner-stop-btn"
                      onClick={stopBarcodeScanner}
                    >
                      إيقاف الكاميرا
                    </button>
                  </div>
                )}
                {scanningBarcode && barcodeEngineHint && (
                  <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)', textAlign: 'center' }}>
                    {barcodeEngineHint}
                  </div>
                )}

                {searchMessage && (
                  <div style={{ fontSize: '0.82rem', color: searchMessage.includes('غير صحيح') || searchMessage.includes('غير صالح') ? 'var(--accent-danger)' : 'var(--accent-primary)' }}>
                    {searchMessage}
                  </div>
                )}

                {searchResults.length > 0 && (
                  <div className="search-results-box">
                    {searchResults.map((item, idx) => (
                      <button
                        key={`${item.isbn}-${idx}`}
                        type="button"
                        className="search-result-item"
                        onClick={() => applyExternalResult(item)}
                      >
                        {item.coverUrl ? (
                          <img
                            src={item.coverUrl}
                            alt=""
                            style={{ width: 38, height: 56, objectFit: 'cover', borderRadius: 4, flexShrink: 0 }}
                          />
                        ) : (
                          <div style={{ width: 38, height: 56, background: 'var(--accent-primary)', borderRadius: 4, flexShrink: 0 }} />
                        )}
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>{item.title}</div>
                          <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>
                            {item.author || 'مؤلف غير مذكور'}
                            {item.publishedYear ? ` • ${item.publishedYear}` : ''}
                            {item.pageCount > 0 ? ` • ${item.pageCount} ص` : ''}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--accent-primary)', marginTop: 2 }}>
                            {formatCatalogSource(item)}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Book Fields */}
            <div className="form-grid">
              <div className="form-field">
                <label className="form-label" htmlFor="book-title-input">
                  عنوان الكتاب *
                  {fieldConfidence?.title ? (
                    <span className="pill mono" style={{ marginRight: 6, fontSize: '0.68rem', padding: '1px 6px' }}>
                      {fieldConfidence.title}%
                    </span>
                  ) : null}
                </label>
                <input
                  id="book-title-input"
                  className="input"
                  required
                  maxLength={250}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="مثال: كشاف القناع عن الإقناع"
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="book-author-input">
                  المؤلف
                  {fieldConfidence?.author ? (
                    <span className="pill mono" style={{ marginRight: 6, fontSize: '0.68rem', padding: '1px 6px' }}>
                      {fieldConfidence.author}%
                    </span>
                  ) : null}
                </label>
                <input
                  id="book-author-input"
                  className="input"
                  maxLength={200}
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder="مثال: منصور بن يونس البهوتي"
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="book-editor-input">
                  المحقق / المترجم
                  {fieldConfidence?.editor ? (
                    <span className="pill mono" style={{ marginRight: 6, fontSize: '0.68rem', padding: '1px 6px' }}>
                      {fieldConfidence.editor}%
                    </span>
                  ) : null}
                </label>
                <input
                  id="book-editor-input"
                  className="input"
                  maxLength={200}
                  value={editor}
                  onChange={(e) => setEditor(e.target.value)}
                  placeholder="اختياري (مثال: محمد محيي الدين)"
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="book-edition-input">
                  الطبعة / عدد المجلدات
                  {fieldConfidence?.edition ? (
                    <span className="pill mono" style={{ marginRight: 6, fontSize: '0.68rem', padding: '1px 6px' }}>
                      {fieldConfidence.edition}%
                    </span>
                  ) : null}
                </label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    id="book-edition-input"
                    className="input"
                    maxLength={80}
                    value={edition}
                    onChange={(e) => setEdition(e.target.value)}
                    placeholder="الأولى / المحققة"
                  />
                  <input
                    id="book-volumes-input"
                    className="input mono"
                    type="number"
                    min={1}
                    max={500}
                    style={{ width: 90 }}
                    value={volumeCount}
                    onChange={(e) => setVolumeCount(e.target.value)}
                    placeholder="1"
                    title="عدد المجلدات"
                    aria-label="عدد المجلدات"
                  />
                </div>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="book-status-select">حالة الكتاب</label>
                <select
                  id="book-status-select"
                  className="select"
                  value={readingStatus}
                  onChange={(e) => setReadingStatus(e.target.value as ReadingStatus)}
                >
                  <option value="want_to_read">أريد قراءته</option>
                  <option value="reading">أقرأه حالياً</option>
                  <option value="finished">منتهي</option>
                  <option value="paused">متوقف مؤقتاً</option>
                  <option value="wishlist">قائمة الشراء (أمنيات)</option>
                </select>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="book-pages-input">عدد الصفحات</label>
                <input
                  id="book-pages-input"
                  className="input"
                  type="number"
                  min={0}
                  max={50000}
                  value={pageCount}
                  onChange={(e) => setPageCount(e.target.value)}
                  placeholder="320"
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="book-isbn-input">
                  رقم ISBN
                  {fieldConfidence?.isbn ? (
                    <span className="pill mono" style={{ marginRight: 6, fontSize: '0.68rem', padding: '1px 6px' }}>
                      {fieldConfidence.isbn}%
                    </span>
                  ) : null}
                </label>
                <input
                  id="book-isbn-input"
                  className="input mono"
                  maxLength={32}
                  value={isbn}
                  onChange={(e) => setIsbn(e.target.value)}
                  placeholder="978..."
                />
                {isbn.trim() && isbnValidation.isIsbnAttempt && (
                  <div
                    style={{
                      fontSize: '0.74rem',
                      marginTop: 3,
                      color: isbnValidation.valid ? 'var(--accent-success)' : 'var(--accent-danger)',
                    }}
                  >
                    {isbnValidation.valid
                      ? `رقم ${isbnValidation.format} صحيح`
                      : 'خانة التحقق غير صحيحة — راجع الرقم'}
                  </div>
                )}
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="book-publisher-input">
                  الناشر / السنة
                  {fieldConfidence?.publisher ? (
                    <span className="pill mono" style={{ marginRight: 6, fontSize: '0.68rem', padding: '1px 6px' }}>
                      {fieldConfidence.publisher}%
                    </span>
                  ) : null}
                </label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    id="book-publisher-input"
                    className="input"
                    maxLength={160}
                    value={publisher}
                    onChange={(e) => setPublisher(e.target.value)}
                    placeholder="دار النشر"
                  />
                  <input
                    className="input mono"
                    type="number"
                    style={{ width: 90 }}
                    value={publishedYear}
                    onChange={(e) => setPublishedYear(e.target.value)}
                    placeholder="2024"
                  />
                </div>
              </div>

              <div className="form-field full">
                <label className="form-label" htmlFor="book-desc-input">نبذة أو كلمات مفتاحية (تساعد في دقة التصنيف الآلي)</label>
                <textarea
                  id="book-desc-input"
                  className="textarea"
                  maxLength={3000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="وصف مختصر لموضوع الكتاب..."
                  style={{ minHeight: 62 }}
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="book-tags-input">وسوم (افصل بينها بفاصلة)</label>
                <input
                  id="book-tags-input"
                  className="input"
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  placeholder="تاريخ، مهم، مرجع"
                />
              </div>

              <div className="form-field">
                <label className="form-label">استبدال صورة الغلاف فقط</label>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                    <Upload size={14} />
                    <span>تغيير الغلاف</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleCoverUpload}
                      style={{ display: 'none' }}
                    />
                  </label>
                  {coverUrl && (
                    <img
                      src={coverUrl}
                      alt="معاينة الغلاف"
                      style={{ width: 28, height: 40, objectFit: 'cover', borderRadius: 4 }}
                    />
                  )}
                </div>
              </div>

              {readingStatus === 'wishlist' && (
                <>
                  <div className="form-field">
                    <label className="form-label">المتجر / المكتبة</label>
                    <input
                      className="input"
                      value={wishlistStore}
                      onChange={(e) => setWishlistStore(e.target.value)}
                      placeholder="جرير / العبيكان / متجر إلكتروني"
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">السعر (ر.س)</label>
                    <input
                      className="input"
                      type="number"
                      min={0}
                      step="0.5"
                      value={wishlistPrice}
                      onChange={(e) => setWishlistPrice(e.target.value)}
                      placeholder="45"
                    />
                  </div>
                  <div className="form-field full">
                    <label className="form-label">رابط الشراء (اختياري)</label>
                    <input
                      className="input"
                      value={wishlistUrl}
                      onChange={(e) => setWishlistUrl(e.target.value)}
                      placeholder="https://..."
                    />
                  </div>
                </>
              )}
            </div>

            {/* Auto-Classification & Shelf Placement Panel */}
            {readingStatus !== 'wishlist' && (
              <div className={`classify-box ${mode === 'manual' || overrideShelf ? 'manual' : ''}`}>
                <div className="classify-header">
                  <span className="classify-badge">
                    {mode === 'manual' || overrideShelf ? (
                      <>
                        <Lock size={15} />
                        تسكين يدوي مثبّت
                      </>
                    ) : (
                      <>
                        <Sparkles size={15} />
                        التصنيف والتسكين الآلي
                      </>
                    )}
                  </span>
                  {mode !== 'manual' && !overrideShelf && (
                    <span className="pill auto mono">{suggestion.confidence}%</span>
                  )}
                </div>

                <div className="segmented" style={{ marginBottom: 10 }}>
                  <button
                    type="button"
                    className={mode === 'auto' ? 'active' : ''}
                    onClick={() => {
                      setMode('auto');
                      setOverrideShelf(false);
                    }}
                  >
                    آلي ذكي
                  </button>
                  <button
                    type="button"
                    className={mode === 'dewey' ? 'active' : ''}
                    onClick={() => {
                      setMode('dewey');
                      setOverrideShelf(false);
                    }}
                  >
                    ديوي العشري
                  </button>
                  <button
                    type="button"
                    className={mode === 'manual' ? 'active' : ''}
                    onClick={() => {
                      setMode('manual');
                      setOverrideShelf(true);
                      if (!selectedShelfId) setSelectedShelfId(suggestion.shelfId || shelves[0]?.id || '');
                      setManualCategoryKey(suggestion.categoryKey);
                    }}
                  >
                    يدوي
                  </button>
                </div>

                {mode !== 'manual' && !overrideShelf ? (
                  <div className="classify-dest">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: '0.94rem' }}>
                      <CheckCircle2 size={16} color="var(--accent-primary)" />
                      <span>
                        {suggestion.cabinetName ? `${suggestion.cabinetName} ← ` : ''}
                        {suggestion.shelfName}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
                      التصنيف: <strong>{suggestion.categoryLabel}</strong> • رمز ديوي:{' '}
                      <span className="mono">{suggestion.deweyCode}</span> ({suggestion.deweyLabel}) • الترتيب المقترح: #{suggestion.positionInShelf}
                    </div>
                    {(suggestion.prevBookTitle || suggestion.nextBookTitle) && (
                      <div style={{ fontSize: '0.79rem', color: 'var(--ink-secondary)' }}>
                        موضعه بين الكتب:{' '}
                        <strong>
                          {[
                            suggestion.prevBookTitle ? `بعد «${suggestion.prevBookTitle}»` : '',
                            suggestion.nextBookTitle ? `قبل «${suggestion.nextBookTitle}»` : '',
                          ]
                            .filter(Boolean)
                            .join(' • ')}
                        </strong>
                      </div>
                    )}
                    <div style={{ fontSize: '0.78rem', color: 'var(--accent-primary)' }}>
                      السبب: {suggestion.reason}
                    </div>
                    {suggestion.overflowedFromShelfName && (
                      <div style={{ fontSize: '0.78rem', color: 'var(--accent-warning, #9a6700)', fontWeight: 600 }}>
                        امتداد آلي: وصل رف «{suggestion.overflowedFromShelfName}» إلى سعته ({parsedVolumeCount} مجلد) فوُجّه الكتاب تلقائياً إلى «{suggestion.shelfName}».
                      </div>
                    )}
                    {suggestion.isShelfFull && !suggestion.overflowedFromShelfName && (
                      <div style={{ fontSize: '0.78rem', color: 'var(--accent-danger)', fontWeight: 600 }}>
                        تنبيه: وصل هذا الرف إلى سعته ولا يوجد رف بديل متسع حالياً.
                      </div>
                    )}
                    <div style={{ marginTop: 6 }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setOverrideShelf(true);
                          setSelectedShelfId(suggestion.shelfId || shelves[0]?.id || '');
                        }}
                        id="override-placement-btn"
                      >
                        وضع في مكان آخر (تثبيت يدوي)
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="form-grid" style={{ marginTop: 6 }}>
                    <div className="form-field full">
                      <label className="form-label" htmlFor="manual-shelf-select">اختر الرف المطلوب</label>
                      <select
                        id="manual-shelf-select"
                        className="select"
                        value={effectiveShelfId}
                        onChange={(e) => setSelectedShelfId(e.target.value)}
                      >
                        {shelves.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.cabinetName ? `${s.cabinetName} ← ` : ''}{s.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    {mode === 'manual' && (
                      <div className="form-field">
                        <label className="form-label">القسم الموضوعي</label>
                        <select
                          className="select"
                          value={manualCategoryKey}
                          onChange={(e) => setManualCategoryKey(e.target.value)}
                        >
                          {CATEGORY_CATALOG.map((c) => (
                            <option key={c.key} value={c.key}>{c.label}</option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="form-field">
                      <label className="form-label">رمز ديوي (اختياري)</label>
                      <input
                        className="input mono"
                        value={deweyInput}
                        onChange={(e) => setDeweyInput(e.target.value)}
                        placeholder={suggestion.deweyCode || '813'}
                      />
                    </div>

                    <div className="form-field full">
                      <label className="form-label">ملاحظة مكان إضافية (اختياري)</label>
                      <input
                        className="input"
                        value={locationNote}
                        onChange={(e) => setLocationNote(e.target.value)}
                        placeholder="مثال: الصف الأمامي بجانب المكتب"
                      />
                    </div>

                    {author.trim() && (
                      <div className="form-field full">
                        <label className="checkbox-row">
                          <input
                            type="checkbox"
                            checked={rememberAuthorRule}
                            onChange={(e) => setRememberAuthorRule(e.target.checked)}
                          />
                          <span>
                            تذكّر هذا المكان تلقائياً لجميع كتب المؤلف «{author.trim()}» مستقبلاً
                          </span>
                        </label>
                      </div>
                    )}

                    {mode !== 'manual' && (
                      <div className="form-field full">
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ alignSelf: 'flex-start' }}
                          onClick={() => setOverrideShelf(false)}
                        >
                          العودة إلى المكان المقترح آلياً
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {mode === 'dewey' && !overrideShelf && (
                  <div style={{ marginTop: 8 }}>
                    <label className="form-label" htmlFor="dewey-override-input">
                      تعديل رمز ديوي (اختياري — يتغير الرف فورياً)
                    </label>
                    <input
                      id="dewey-override-input"
                      className="input mono"
                      style={{ marginTop: 4, maxWidth: 160 }}
                      value={deweyInput}
                      onChange={(e) => setDeweyInput(e.target.value)}
                      placeholder={suggestion.deweyCode}
                    />
                  </div>
                )}
              </div>
            )}

            {!editingBook && duplicateMatches.length > 0 && (
              <div
                id="duplicate-warning-card"
                role="alert"
                style={{
                  padding: 12,
                  borderRadius: 10,
                  background: 'rgba(212, 168, 87, 0.14)',
                  border: '1px solid var(--accent-brass, #b78932)',
                  fontSize: '0.84rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ fontWeight: 700, color: 'var(--ink-primary)' }}>
                  تنبيه تكرار: هذا الكتاب موجود مسبقاً في مكتبتك ({duplicateMatches.length})
                </div>
                <ul style={{ margin: 0, paddingRight: 18, color: 'var(--ink-secondary)', lineHeight: 1.6 }}>
                  {duplicateMatches.slice(0, 3).map((dup) => (
                    <li key={dup.id}>
                      <strong>{dup.title}</strong>
                      {dup.author ? ` — ${dup.author}` : ''}
                      {dup.isbn ? ` (${dup.isbn})` : ''}
                      {dup.shelfId ? ` • ${shelves.find((s) => s.id === dup.shelfId)?.name || 'رف غير محدّد'}` : ''}
                    </li>
                  ))}
                </ul>
                <label className="checkbox-row" style={{ marginTop: 2 }}>
                  <input
                    id="confirm-duplicate-checkbox"
                    type="checkbox"
                    checked={confirmDuplicate}
                    onChange={(e) => setConfirmDuplicate(e.target.checked)}
                  />
                  <span>إضافة كنسخة أخرى في المكتبة</span>
                </label>
              </div>
            )}

            {formError && (
              <div style={{ color: 'var(--accent-danger)', fontSize: '0.86rem', fontWeight: 600 }}>
                {formError}
              </div>
            )}
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              إلغاء
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={saving || coverScanning}
              id="save-book-submit-btn"
            >
              {saving
                ? 'جارٍ الحفظ...'
                : editingBook
                ? 'حفظ التعديلات'
                : 'حفظ الكتاب في مكانه'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
