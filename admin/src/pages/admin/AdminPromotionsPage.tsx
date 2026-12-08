import React, { useEffect, useRef, useState } from 'react';
import { productService } from '../../services/product.service';
import { promotionService } from '../../services/promotion.service';
import type { ProductListItem } from '../../types/product';
import PromotionNotifyModal from './PromotionNotifyModal';
import type {
  DiscountType,
  Promotion,
  PromotionDetailResponse,
  PromotionFormParams,
  PromotionVoucher,
  SyncPromotionProductInput,
  SyncPromotionTierInput,
} from '../../types/promotion';

type PanelTab = 'INFO' | 'PRODUCT' | 'INVOICE' | 'VOUCHER';

function formatDate(dateStr: string): string {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-');
  return d && m && y ? `${d}/${m}/${y}` : dateStr;
}

function formatVnd(val: number): string {
  return Number(val || 0).toLocaleString('vi-VN') + ' đ';
}

function normalizeText(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

function renderDiscountBadge(
  rule: {
    discountType: DiscountType;
    discountPercent: number;
    discountAmount: number | null;
    maxDiscountAmount: number | null;
  },
  theme: 'product' | 'invoice' | 'voucher',
) {
  const palette = {
    product: { pctBg: '#fff0f6', pctFg: '#d6336c', fixBg: '#e6fcf5', fixFg: '#0ca678' },
    invoice: { pctBg: '#fff4e6', pctFg: '#d9480f', fixBg: '#e6fcf5', fixFg: '#0ca678' },
    voucher: { pctBg: '#f3f0ff', pctFg: '#6741d9', fixBg: '#e6fcf5', fixFg: '#0ca678' },
  }[theme];

  if (rule.discountType === 'FIXED') {
    return (
      <span
        style={{
          display: 'inline-block',
          background: palette.fixBg,
          color: palette.fixFg,
          fontWeight: 800,
          padding: '3px 9px',
          borderRadius: '6px',
          fontSize: '12.5px',
          whiteSpace: 'nowrap',
        }}
      >
        -{formatVnd(rule.discountAmount ?? 0)}
      </span>
    );
  }
  return (
    <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
      <span
        style={{
          background: palette.pctBg,
          color: palette.pctFg,
          fontWeight: 800,
          padding: '3px 9px',
          borderRadius: '6px',
          fontSize: '12.5px',
          whiteSpace: 'nowrap',
        }}
      >
        -{rule.discountPercent}%
      </span>
      {rule.maxDiscountAmount !== null && rule.maxDiscountAmount !== undefined && (
        <span style={{ fontSize: '11px', color: '#6b7488', fontWeight: 600, whiteSpace: 'nowrap' }}>
          Tối đa {formatVnd(rule.maxDiscountAmount)}
        </span>
      )}
    </div>
  );
}

export default function AdminPromotionsPage() {
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [loading, setLoading] = useState(false);

  // Bộ lọc đang chọn (Draft)
  const [filterType, setFilterType] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [filterIsActive, setFilterIsActive] = useState<string>('');
  const [filterFromDate, setFilterFromDate] = useState<string>('');
  const [filterToDate, setFilterToDate] = useState<string>('');
  const [filterMinDiscount, setFilterMinDiscount] = useState<string>('');
  const [filterMaxDiscount, setFilterMaxDiscount] = useState<string>('');
  const [filterSortBy, setFilterSortBy] = useState<string>('newest');

  // Bộ lọc đã ấn Tìm kiếm (Applied)
  const [appliedFilters, setAppliedFilters] = useState({
    promoType: '',
    status: 'ALL',
    search: '',
    isActive: '',
    fromDate: '',
    toDate: '',
    minDiscount: '',
    maxDiscount: '',
    sortBy: 'newest',
  });

  // Modal Tạo chương trình mới
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [createForm, setCreateForm] = useState<PromotionFormParams>({
    promotionName: '',
    promoType: 'ALL',
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    isActive: true,
  });

  // ================= SIDE-BY-SIDE MAIN–SUBFORM STATE =================
  const [selectedPromoId, setSelectedPromoId] = useState<number | null>(null);
  const [detailData, setDetailData] = useState<PromotionDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<PanelTab>('INFO');

  // Main form editable state (Tab Thông tin)
  const [mainForm, setMainForm] = useState({
    promotionName: '',
    startDate: '',
    endDate: '',
    isActive: true,
  });
  const [savingMain, setSavingMain] = useState(false);

  // Subform 1 (PRODUCT): hỗ trợ tìm kiếm theo tên/mã SP + giảm % (có tối đa) và giảm tiền cố định
  const [allProducts, setAllProducts] = useState<ProductListItem[]>([]);
  const [selectedProductId, setSelectedProductId] = useState<number | ''>('');
  const [productSearchQuery, setProductSearchQuery] = useState('');
  const [productDropdownOpen, setProductDropdownOpen] = useState(false);
  const [productSearchLoading, setProductSearchLoading] = useState(false);
  const productPickerRef = useRef<HTMLDivElement | null>(null);
  const [productDiscountType, setProductDiscountType] = useState<DiscountType>('PERCENT');
  const [productDiscountPct, setProductDiscountPct] = useState<number>(10);
  const [productMaxDiscount, setProductMaxDiscount] = useState<number | ''>('');
  const [productFixedAmount, setProductFixedAmount] = useState<number>(50000);

  // Subform 2 (INVOICE): hỗ trợ giảm % (có tối đa) và giảm tiền cố định
  const [tierMinAmount, setTierMinAmount] = useState<number>(500000);
  const [tierDiscountType, setTierDiscountType] = useState<DiscountType>('PERCENT');
  const [tierDiscountPct, setTierDiscountPct] = useState<number>(10);
  const [tierMaxDiscount, setTierMaxDiscount] = useState<number | ''>(100000);
  const [tierFixedAmount, setTierFixedAmount] = useState<number>(50000);

  // Subform 3 (VOUCHER): Hệ thống tự sinh mã ngẫu nhiên hoàn toàn (không nhập tay); nhiều TK dùng chung 1 mã, mỗi TK 1 lần
  const [singleDiscountType, setSingleDiscountType] = useState<DiscountType>('PERCENT');
  const [singleVoucherPct, setSingleVoucherPct] = useState<number>(10);
  const [singleMaxDiscount, setSingleMaxDiscount] = useState<number | ''>(100000);
  const [singleFixedAmount, setSingleFixedAmount] = useState<number>(50000);
  const [singleVoucherLimit, setSingleVoucherLimit] = useState<number | ''>(100);
  const [lastCreatedVoucherCode, setLastCreatedVoucherCode] = useState<string>('');

  // Thống kê tổng quan hệ thống
  const [overviewStats, setOverviewStats] = useState({
    total: 0,
    running: 0,
    productsAssigned: 0,
    vouchersCount: 0,
  });

  const handleSearch = () => {
    if (filterFromDate && filterToDate && filterFromDate > filterToDate) {
      alert('"Từ ngày" phải trước hoặc bằng "Đến ngày"');
      return;
    }
    if (
      filterMinDiscount !== '' &&
      filterMaxDiscount !== '' &&
      Number(filterMinDiscount) > Number(filterMaxDiscount)
    ) {
      alert('Mức giảm tối thiểu không được lớn hơn mức giảm tối đa');
      return;
    }
    setAppliedFilters({
      promoType: filterType,
      status: filterStatus,
      search: search.trim(),
      isActive: filterIsActive,
      fromDate: filterFromDate,
      toDate: filterToDate,
      minDiscount: filterMinDiscount,
      maxDiscount: filterMaxDiscount,
      sortBy: filterSortBy,
    });
  };

  const handleResetFilters = () => {
    setSearch('');
    setFilterType('');
    setFilterStatus('ALL');
    setFilterIsActive('');
    setFilterFromDate('');
    setFilterToDate('');
    setFilterMinDiscount('');
    setFilterMaxDiscount('');
    setFilterSortBy('newest');
    setAppliedFilters({
      promoType: '',
      status: 'ALL',
      search: '',
      isActive: '',
      fromDate: '',
      toDate: '',
      minDiscount: '',
      maxDiscount: '',
      sortBy: 'newest',
    });
  };

  const advancedFilterCount = [
    filterIsActive !== '',
    filterFromDate !== '',
    filterToDate !== '',
    filterMinDiscount !== '',
    filterMaxDiscount !== '',
    filterSortBy !== 'newest',
  ].filter(Boolean).length;

  const hasAnyFilter =
    search !== '' ||
    filterType !== '' ||
    filterStatus !== 'ALL' ||
    advancedFilterCount > 0 ||
    appliedFilters.search !== '' ||
    appliedFilters.promoType !== '' ||
    appliedFilters.status !== 'ALL' ||
    appliedFilters.isActive !== '' ||
    appliedFilters.fromDate !== '' ||
    appliedFilters.toDate !== '' ||
    appliedFilters.minDiscount !== '' ||
    appliedFilters.maxDiscount !== '' ||
    appliedFilters.sortBy !== 'newest';

  // Modal sinh voucher hàng loạt và modal gửi thông báo
  const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);
  const [isNotifyOpen, setIsNotifyOpen] = useState(false);
  type BatchVoucherParams = {
    count: number;
    discountPercent: number;
    usageLimit: number | null;
    prefix: string;
    codeLength: number;
  };
  const [batchParams, setBatchParams] = useState<BatchVoucherParams>({
    count: 20,
    discountPercent: 10,
    usageLimit: 1,
    prefix: 'SALE',
    codeLength: 8,
  });
  const [generatedBatchCodes, setGeneratedBatchCodes] = useState<string[]>([]);

  // Tải danh sách khuyến mãi theo appliedFilters
  const fetchPromotions = async () => {
    setLoading(true);
    try {
      const res = await promotionService.list({
        promoType: appliedFilters.promoType || undefined,
        status: appliedFilters.status !== 'ALL' ? appliedFilters.status : undefined,
        search: appliedFilters.search || undefined,
        isActive: appliedFilters.isActive !== '' ? appliedFilters.isActive === 'true' : undefined,
        fromDate: appliedFilters.fromDate || undefined,
        toDate: appliedFilters.toDate || undefined,
        minDiscount: appliedFilters.minDiscount !== '' ? Number(appliedFilters.minDiscount) : undefined,
        maxDiscount: appliedFilters.maxDiscount !== '' ? Number(appliedFilters.maxDiscount) : undefined,
        sortBy: appliedFilters.sortBy || undefined,
      });

      let list = [...(res.items || [])];
      if (appliedFilters.isActive !== '') {
        const wantActive = appliedFilters.isActive === 'true';
        list = list.filter((p) => Boolean(p.isActive) === wantActive);
      }
      if (appliedFilters.fromDate) {
        list = list.filter((p) => p.endDate >= appliedFilters.fromDate);
      }
      if (appliedFilters.toDate) {
        list = list.filter((p) => p.startDate <= appliedFilters.toDate);
      }
      if (appliedFilters.sortBy === 'oldest') {
        list.sort((a, b) => a.promotionId - b.promotionId);
      } else if (appliedFilters.sortBy === 'end_asc') {
        list.sort((a, b) => a.endDate.localeCompare(b.endDate) || b.promotionId - a.promotionId);
      } else if (appliedFilters.sortBy === 'start_asc') {
        list.sort((a, b) => a.startDate.localeCompare(b.startDate) || b.promotionId - a.promotionId);
      } else if (appliedFilters.sortBy === 'name_asc') {
        list.sort((a, b) => a.promotionName.localeCompare(b.promotionName, 'vi') || b.promotionId - a.promotionId);
      } else {
        list.sort((a, b) => b.promotionId - a.promotionId);
      }

      setPromotions(list);
    } catch (err: any) {
      const detail = err.response?.data?.details ? `\n(${err.response.data.details})` : '';
      alert((err.response?.data?.message || err.message || 'Lỗi khi tải danh sách khuyến mãi') + detail);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchPromotions();
  }, [appliedFilters]);

  const fetchOverviewStats = async () => {
    try {
      const res = await promotionService.list({ size: 100 });
      const items = res.items || [];
      const total = items.length;
      const running = items.filter((p) => p.status === 'RUNNING' && p.isActive).length;
      const productsAssigned = items.reduce((s, p) => s + Number(p.productsCount ?? 0), 0);
      const vouchersCount = items.reduce((s, p) => s + Number(p.vouchersCount ?? 0), 0);
      setOverviewStats({ total, running, productsAssigned, vouchersCount });
    } catch (err) {
      console.error('Lỗi khi tải thống kê tổng quan:', err);
    }
  };

  useEffect(() => {
    void fetchOverviewStats();
  }, []);

  // Mở panel chi tiết bên phải (Main–Subform kiểu Hóa đơn) mà không rời khỏi danh sách
  const openSidePanel = async (id: number, preferredTab?: PanelTab) => {
    const wasOpen = selectedPromoId !== null;
    setSelectedPromoId(id);
    setDetailLoading(true);
    setLastCreatedVoucherCode('');
    setSelectedProductId('');
    setProductSearchQuery('');
    setProductDropdownOpen(false);
    try {
      const [data, pRes] = await Promise.all([
        promotionService.get(id),
        allProducts.length ? Promise.resolve({ items: allProducts }) : productService.list({ page: 1, size: 100 }),
      ]);
      setDetailData(data);
      setMainForm({
        promotionName: data.promotion.promotionName,
        startDate: data.promotion.startDate,
        endDate: data.promotion.endDate,
        isActive: data.promotion.isActive,
      });
      if (!allProducts.length) setAllProducts(pRes.items);

      if (preferredTab) {
        setActiveTab(preferredTab);
      } else if (!wasOpen) {
        setActiveTab('INFO');
      }
    } catch (err: any) {
      alert(err.response?.data?.message || 'Lỗi khi tải chi tiết khuyến mãi');
    } finally {
      setDetailLoading(false);
    }
  };

  const closeSidePanel = () => {
    setSelectedPromoId(null);
    setDetailData(null);
    setLastCreatedVoucherCode('');
    setSelectedProductId('');
    setProductSearchQuery('');
    setProductDropdownOpen(false);
  };

  const reloadDetail = async (id: number) => {
    try {
      const data = await promotionService.get(id);
      setDetailData(data);
      setMainForm({
        promotionName: data.promotion.promotionName,
        startDate: data.promotion.startDate,
        endDate: data.promotion.endDate,
        isActive: data.promotion.isActive,
      });
      void fetchPromotions();
      void fetchOverviewStats();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Lỗi khi làm mới chi tiết khuyến mãi');
    }
  };

  // Tạo chương trình mới -> tự mở panel bên phải ngay
  const handleCreatePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createForm.endDate < createForm.startDate) {
      alert('Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu');
      return;
    }
    try {
      const created = await promotionService.create({
        promotionName: createForm.promotionName,
        promoType: 'ALL',
        startDate: createForm.startDate,
        endDate: createForm.endDate,
        isActive: createForm.isActive,
      });
      setIsCreateModalOpen(false);
      await fetchPromotions();
      await fetchOverviewStats();
      await openSidePanel(created.promotionId, 'PRODUCT');
    } catch (err: any) {
      alert(err.response?.data?.message || 'Tạo chương trình thất bại');
    }
  };

  // Lưu thông tin trên Main Form (Tab Thông tin)
  const handleSaveMainForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailData) return;
    if (mainForm.endDate < mainForm.startDate) {
      alert('Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu');
      return;
    }
    setSavingMain(true);
    try {
      await promotionService.update(detailData.promotion.promotionId, {
        promotionName: mainForm.promotionName,
        startDate: mainForm.startDate,
        endDate: mainForm.endDate,
        isActive: mainForm.isActive,
      });
      await reloadDetail(detailData.promotion.promotionId);
      alert('Đã cập nhật thông tin chương trình khuyến mãi!');
    } catch (err: any) {
      alert(err.response?.data?.message || 'Cập nhật chương trình thất bại');
    } finally {
      setSavingMain(false);
    }
  };

  const handleToggleActive = async (promo: Promotion) => {
    try {
      await promotionService.toggleActive(promo.promotionId, !promo.isActive);
      void fetchPromotions();
      void fetchOverviewStats();
      if (selectedPromoId === promo.promotionId) {
        void reloadDetail(promo.promotionId);
      }
    } catch (err: any) {
      alert(err.response?.data?.message || 'Không thể đổi trạng thái');
    }
  };

  const handleDeletePromo = async (id: number) => {
    if (!window.confirm('Bạn có chắc chắn muốn xóa chương trình khuyến mãi này?')) return;
    try {
      await promotionService.remove(id);
      void fetchPromotions();
      void fetchOverviewStats();
      if (selectedPromoId === id) {
        closeSidePanel();
      }
    } catch (err: any) {
      alert(err.response?.data?.message || 'Xóa thất bại');
    }
  };

  const handleAddProduct = async () => {
    if (!detailData) return;
    if (selectedProductId === '') {
      alert('Vui lòng chọn sản phẩm');
      return;
    }
    if (productDiscountType === 'PERCENT' && (productDiscountPct <= 0 || productDiscountPct > 100)) {
      alert('Phần trăm giảm phải từ 1 đến 100');
      return;
    }
    if (productDiscountType === 'FIXED' && productFixedAmount <= 0) {
      alert('Số tiền giảm phải lớn hơn 0');
      return;
    }

    const existing: SyncPromotionProductInput[] = (detailData.products || [])
      .filter((p) => p.productId !== selectedProductId)
      .map((p) => ({
        productId: p.productId,
        discountType: p.discountType,
        discountPercent: p.discountPercent,
        discountAmount: p.discountAmount,
        maxDiscountAmount: p.maxDiscountAmount,
      }));

    const next: SyncPromotionProductInput = {
      productId: Number(selectedProductId),
      discountType: productDiscountType,
      discountPercent: productDiscountType === 'PERCENT' ? Number(productDiscountPct) : 0,
      discountAmount: productDiscountType === 'FIXED' ? Number(productFixedAmount) : null,
      maxDiscountAmount:
        productDiscountType === 'PERCENT' && productMaxDiscount !== '' ? Number(productMaxDiscount) : null,
    };

    try {
      await promotionService.syncProducts(detailData.promotion.promotionId, [...existing, next]);
      setSelectedProductId('');
      setProductSearchQuery('');
      await reloadDetail(detailData.promotion.promotionId);
    } catch (err: any) {
      alert(err.response?.data?.message || 'Thêm sản phẩm thất bại');
    }
  };

  const handleRemoveProduct = async (productId: number) => {
    if (!detailData) return;
    const updated: SyncPromotionProductInput[] = (detailData.products || [])
      .filter((p) => p.productId !== productId)
      .map((p) => ({
        productId: p.productId,
        discountType: p.discountType,
        discountPercent: p.discountPercent,
        discountAmount: p.discountAmount,
        maxDiscountAmount: p.maxDiscountAmount,
      }));
    try {
      await promotionService.syncProducts(detailData.promotion.promotionId, updated);
      await reloadDetail(detailData.promotion.promotionId);
    } catch (err: any) {
      alert(err.response?.data?.message || 'Xóa sản phẩm thất bại');
    }
  };

  // Subform 2: Bậc hóa đơn (hỗ trợ giảm % kèm tối đa + giảm theo tiền)
  const handleAddTier = async () => {
    if (!detailData) return;
    const current = detailData.tiers || [];
    if (current.some((t) => t.minInvoiceAmount === tierMinAmount)) {
      alert('Đã tồn tại bậc với mức tiền này!');
      return;
    }
    if (tierDiscountType === 'PERCENT' && (tierDiscountPct <= 0 || tierDiscountPct > 100)) {
      alert('Phần trăm giảm phải từ 1% đến 100%');
      return;
    }
    if (tierDiscountType === 'FIXED' && tierFixedAmount <= 0) {
      alert('Số tiền giảm phải lớn hơn 0');
      return;
    }

    const updated: SyncPromotionTierInput[] = [
      ...current.map((t) => ({
        minInvoiceAmount: t.minInvoiceAmount,
        discountType: t.discountType,
        discountPercent: t.discountPercent,
        discountAmount: t.discountAmount,
        maxDiscountAmount: t.maxDiscountAmount,
      })),
      {
        minInvoiceAmount: Number(tierMinAmount),
        discountType: tierDiscountType,
        discountPercent: tierDiscountType === 'PERCENT' ? Number(tierDiscountPct) : 0,
        discountAmount: tierDiscountType === 'FIXED' ? Number(tierFixedAmount) : null,
        maxDiscountAmount:
          tierDiscountType === 'PERCENT' && tierMaxDiscount !== '' ? Number(tierMaxDiscount) : null,
      },
    ].sort((a, b) => a.minInvoiceAmount - b.minInvoiceAmount);

    try {
      await promotionService.syncTiers(detailData.promotion.promotionId, updated);
      await reloadDetail(detailData.promotion.promotionId);
    } catch (err: any) {
      alert(err.response?.data?.message || 'Thêm bậc thất bại');
    }
  };

  const handleRemoveTier = async (minAmount: number) => {
    if (!detailData) return;
    const updated: SyncPromotionTierInput[] = (detailData.tiers || [])
      .filter((t) => t.minInvoiceAmount !== minAmount)
      .map((t) => ({
        minInvoiceAmount: t.minInvoiceAmount,
        discountType: t.discountType,
        discountPercent: t.discountPercent,
        discountAmount: t.discountAmount,
        maxDiscountAmount: t.maxDiscountAmount,
      }));
    try {
      await promotionService.syncTiers(detailData.promotion.promotionId, updated);
      await reloadDetail(detailData.promotion.promotionId);
    } catch (err: any) {
      alert(err.response?.data?.message || 'Xóa bậc thất bại');
    }
  };

  // Subform 3: Hệ thống tự sinh mã voucher ngẫu nhiên hoàn toàn (không nhập mã/tiền tố)
  const handleCreateSingleVoucher = async () => {
    if (!detailData) return;
    if (singleDiscountType === 'PERCENT' && (singleVoucherPct <= 0 || singleVoucherPct > 100)) {
      alert('Phần trăm giảm phải từ 1% đến 100%');
      return;
    }
    if (singleDiscountType === 'FIXED' && singleFixedAmount <= 0) {
      alert('Số tiền giảm phải lớn hơn 0');
      return;
    }
    try {
      const res = await promotionService.createVoucher(detailData.promotion.promotionId, {
        codeLength: 10,
        discountType: singleDiscountType,
        discountPercent: singleDiscountType === 'PERCENT' ? Number(singleVoucherPct) : 0,
        discountAmount: singleDiscountType === 'FIXED' ? Number(singleFixedAmount) : null,
        maxDiscountAmount:
          singleDiscountType === 'PERCENT' && singleMaxDiscount !== '' ? Number(singleMaxDiscount) : null,
        usageLimit: singleVoucherLimit !== '' ? Number(singleVoucherLimit) : null,
      });
      setLastCreatedVoucherCode(res.voucherCode);
      await reloadDetail(detailData.promotion.promotionId);
    } catch (err: any) {
      alert(err.response?.data?.message || 'Tạo voucher thất bại');
    }
  };

  const handleGenerateBatch = async () => {
    if (!detailData) {
      alert('Vui lòng chọn chương trình khuyến mãi trước khi sinh voucher.');
      return;
    }

    const count = Math.floor(Number(batchParams.count));
    const discountPercent = Number(batchParams.discountPercent);
    if (!Number.isInteger(count) || count < 1 || count > 500) {
      alert('Số lượng voucher phải từ 1 đến 500.');
      return;
    }
    if (!Number.isFinite(discountPercent) || discountPercent < 1 || discountPercent > 100) {
      alert('Phần trăm giảm phải từ 1% đến 100%.');
      return;
    }
    if (batchParams.usageLimit !== null && batchParams.usageLimit < 1) {
      alert('Lượt dùng tối đa phải lớn hơn 0.');
      return;
    }

    try {
      const createdCodes: string[] = [];
      // Gọi endpoint tạo voucher hiện có theo từng mã để không phụ thuộc API batch chưa được định nghĩa.
      for (let i = 0; i < count; i += 1) {
        const result = await promotionService.createVoucher(detailData.promotion.promotionId, {
          codeLength: batchParams.codeLength,
          discountType: 'PERCENT',
          discountPercent,
          discountAmount: null,
          maxDiscountAmount: null,
          usageLimit: batchParams.usageLimit,
        });
        createdCodes.push(result.voucherCode);
      }

      setGeneratedBatchCodes(createdCodes);
      await reloadDetail(detailData.promotion.promotionId);
    } catch (err: any) {
      alert(err.response?.data?.message || err.message || 'Sinh voucher hàng loạt thất bại.');
    }
  };

  const handleRemoveVoucher = async (v: PromotionVoucher) => {
    try {
      await promotionService.toggleVoucherStatus(v.voucherCode, true);
      if (selectedPromoId) await reloadDetail(selectedPromoId);
    } catch (err: any) {
      alert(err.response?.data?.message || 'Xóa voucher thất bại');
    }
  };

  // Đóng dropdown chọn sản phẩm khi bấm ra ngoài
  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (productPickerRef.current && !productPickerRef.current.contains(e.target as Node)) {
        setProductDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, []);

  // Tìm kiếm thêm sản phẩm từ server khi gõ tên (phòng trường hợp kho có hơn 100 sản phẩm)
  useEffect(() => {
    const trimmed = productSearchQuery.trim();
    if (!productDropdownOpen || !trimmed || selectedProductId !== '') return;
    if (/^#?\d+$/.test(trimmed)) return;

    const timer = setTimeout(async () => {
      setProductSearchLoading(true);
      try {
        const res = await productService.list({ q: trimmed, page: 1, size: 30 });
        if (res.items.length > 0) {
          setAllProducts((prev) => {
            const byId = new Map(prev.map((item) => [item.productId, item]));
            for (const item of res.items) byId.set(item.productId, item);
            return Array.from(byId.values());
          });
        }
      } catch {
        // Giữ kết quả lọc local nếu API lỗi
      } finally {
        setProductSearchLoading(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [productSearchQuery, productDropdownOpen, selectedProductId]);

  const existingProductIds = new Set((detailData?.products || []).map((p) => p.productId));

  const filteredProducts = (() => {
    const rawQ = selectedProductId !== '' ? '' : productSearchQuery.trim();
    if (!rawQ) return allProducts.slice(0, 60);
    const idQuery = rawQ.replace(/^#/, '');
    const normQ = normalizeText(rawQ);
    return allProducts
      .filter((prod) => {
        const matchId = /^\d+$/.test(idQuery) && String(prod.productId).includes(idQuery);
        const matchName = normalizeText(prod.productName).includes(normQ);
        const matchFull = normalizeText(`#${prod.productId} ${prod.productName}`).includes(normQ);
        return matchId || matchName || matchFull;
      })
      .slice(0, 60);
  })();

  const isSplitOpen = selectedPromoId !== null;

  return (
    <div style={{ maxWidth: '1600px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '18px' }}>
      {/* 1. HEADER CHÍNH */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 800, color: '#1d2433', margin: 0 }}>
            Quản lý Khuyến mãi &amp; Voucher
          </h1>
          <p style={{ margin: '4px 0 0', color: '#6b7488', fontSize: '14px' }}>
            Bấm vào một chương trình bên trái để mở bảng chi tiết (Main–Subform) ngay bên phải
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
        <button
          onClick={() => setIsNotifyOpen(true)}
          className="btn btn--ghost"
          style={{ padding: '10px 20px', borderRadius: '10px', fontSize: '15px', fontWeight: 700 }}
        >
          Gửi thông báo
        </button>
        <button
          type="button"
          onClick={() => {
            setCreateForm({
              promotionName: '',
              promoType: 'ALL',
              startDate: new Date().toISOString().slice(0, 10),
              endDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
              isActive: true,
            });
            setIsCreateModalOpen(true);
          }}
          className="btn btn--primary"
          style={{
            padding: '10px 20px',
            borderRadius: '10px',
            fontSize: '15px',
            boxShadow: '0 4px 14px rgba(59, 91, 219, 0.25)',
          }}
        >
          + Tạo chương trình mới
        </button>
        </div>
      </div>

      {/* 2. STATS KPI CARDS */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '14px' }}>
        <div style={{ background: '#fff', padding: '14px 18px', borderRadius: '12px', border: '1px solid #e3e8f2' }}>
          <div style={{ fontSize: '12.5px', color: '#8a93a7', fontWeight: 600 }}>TỔNG CHƯƠNG TRÌNH</div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: '#1d2433', marginTop: '4px' }}>{overviewStats.total}</div>
        </div>
        <div style={{ background: '#fff', padding: '14px 18px', borderRadius: '12px', border: '1px solid #e3e8f2' }}>
          <div style={{ fontSize: '12.5px', color: '#2b8a3e', fontWeight: 600 }}>ĐANG DIỄN RA</div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: '#2b8a3e', marginTop: '4px' }}>{overviewStats.running}</div>
        </div>
        <div style={{ background: '#fff', padding: '14px 18px', borderRadius: '12px', border: '1px solid #e3e8f2' }}>
          <div style={{ fontSize: '12.5px', color: '#0ca678', fontWeight: 600 }}>SẢN PHẨM ĐANG ÁP DỤNG</div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: '#0ca678', marginTop: '4px' }}>{overviewStats.productsAssigned}</div>
        </div>
        <div style={{ background: '#fff', padding: '14px 18px', borderRadius: '12px', border: '1px solid #e3e8f2' }}>
          <div style={{ fontSize: '12.5px', color: '#6741d9', fontWeight: 600 }}>MÃ VOUCHER PHÁT HÀNH</div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: '#6741d9', marginTop: '4px' }}>{overviewStats.vouchersCount}</div>
        </div>
      </div>

      {/* 3. BỘ LỌC TÌM KIẾM & TÌM KIẾM NÂNG CAO */}
      <div
        style={{
          background: '#fff',
          borderRadius: '12px',
          border: '1px solid #e3e8f2',
          padding: '14px 16px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}
      >
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: '10px', flex: 1, minWidth: '300px', flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ flex: 1, minWidth: '220px', position: 'relative' }}>
              <input
                type="text"
                placeholder="Tìm kiếm"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                style={{
                  width: '100%',
                  padding: search ? '9px 32px 9px 14px' : '9px 14px',
                  border: '1px solid #d9deea',
                  borderRadius: '8px',
                  fontSize: '14px',
                  outline: 'none',
                }}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  style={{
                    position: 'absolute',
                    right: '10px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    color: '#8a93a7',
                    cursor: 'pointer',
                    fontSize: '14px',
                  }}
                >
                  ✕
                </button>
              )}
            </div>

            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              style={{
                padding: '9px 12px',
                border: '1px solid #d9deea',
                borderRadius: '8px',
                fontSize: '14px',
                background: '#fff',
                cursor: 'pointer',
              }}
            >
              <option value="">Tất cả nội dung ưu đãi</option>
              <option value="PRODUCT">Có giảm theo sản phẩm</option>
              <option value="INVOICE">Có giảm bậc hóa đơn</option>
              <option value="VOUCHER">Có mã Voucher</option>
            </select>

            <div style={{ display: 'flex', gap: '4px', background: '#f1f3f9', padding: '4px', borderRadius: '8px' }}>
              {[
                { id: 'ALL', label: 'Tất cả' },
                { id: 'RUNNING', label: 'Đang chạy' },
                { id: 'UPCOMING', label: 'Sắp tới' },
                { id: 'EXPIRED', label: 'Kết thúc' },
              ].map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setFilterStatus(st.id)}
                  style={{
                    border: 0,
                    padding: '6px 11px',
                    borderRadius: '6px',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    background: filterStatus === st.id ? '#fff' : 'transparent',
                    color: filterStatus === st.id ? '#1d2433' : '#6b7488',
                    boxShadow: filterStatus === st.id ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                  }}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setShowAdvancedFilters((prev) => !prev)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '9px 14px',
                borderRadius: '8px',
                fontSize: '13.5px',
                fontWeight: 600,
                border: showAdvancedFilters || advancedFilterCount > 0 ? '1px solid #3b5bdb' : '1px solid #d9deea',
                background: showAdvancedFilters || advancedFilterCount > 0 ? '#eef2ff' : '#fff',
                color: showAdvancedFilters || advancedFilterCount > 0 ? '#3b5bdb' : '#475066',
                cursor: 'pointer',
              }}
            >
              <span>Bộ lọc nâng cao</span>
              {advancedFilterCount > 0 && (
                <span style={{ background: '#3b5bdb', color: '#fff', borderRadius: '999px', padding: '1px 7px', fontSize: '11.5px', fontWeight: 700 }}>
                  {advancedFilterCount}
                </span>
              )}
              <span style={{ fontSize: '11px' }}>{showAdvancedFilters ? '▲' : '▼'}</span>
            </button>

            {hasAnyFilter && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="btn btn--outline"
                style={{ padding: '9px 14px', borderRadius: '8px', fontSize: '14px', color: '#6b7488', borderColor: '#d9deea', cursor: 'pointer' }}
              >
                Đặt lại
              </button>
            )}

            <button
              type="button"
              onClick={handleSearch}
              className="btn btn--primary"
              style={{ padding: '9px 20px', borderRadius: '8px', fontSize: '14px', fontWeight: 600, cursor: 'pointer' }}
            >
              Tìm kiếm
            </button>
          </div>
        </div>

        {showAdvancedFilters && (
          <div
            style={{
              background: '#f8f9fc',
              borderRadius: '10px',
              border: '1px solid #e3e8f2',
              padding: '14px 16px',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: '14px',
              alignItems: 'end',
            }}
          >
            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, color: '#475066', marginBottom: '6px' }}>
                Trạng thái kích hoạt
              </label>
              <select
                value={filterIsActive}
                onChange={(e) => setFilterIsActive(e.target.value)}
                style={{ width: '100%', padding: '8px 12px', border: '1px solid #d9deea', borderRadius: '8px', fontSize: '13.5px', background: '#fff' }}
              >
                <option value="">Tất cả (Bật &amp; Tắt)</option>
                <option value="true">Đang bật (Kích hoạt)</option>
                <option value="false">Đang tắt (Tạm ngưng)</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, color: '#475066', marginBottom: '6px' }}>
                Hiệu lực từ ngày
              </label>
              <input
                type="date"
                value={filterFromDate}
                onChange={(e) => setFilterFromDate(e.target.value)}
                style={{ width: '100%', padding: '8px 12px', border: '1px solid #d9deea', borderRadius: '8px', fontSize: '13.5px', background: '#fff' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, color: '#475066', marginBottom: '6px' }}>
                Hiệu lực đến ngày
              </label>
              <input
                type="date"
                value={filterToDate}
                onChange={(e) => setFilterToDate(e.target.value)}
                style={{ width: '100%', padding: '8px 12px', border: '1px solid #d9deea', borderRadius: '8px', fontSize: '13.5px', background: '#fff' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, color: '#475066', marginBottom: '6px' }}>
                Mức chiết khấu (%)
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <input
                  type="number"
                  min="1"
                  max="100"
                  placeholder="Từ %"
                  value={filterMinDiscount}
                  onChange={(e) => setFilterMinDiscount(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                  style={{ width: '100%', padding: '8px 10px', border: '1px solid #d9deea', borderRadius: '8px', fontSize: '13.5px', background: '#fff' }}
                />
                <span style={{ color: '#8a93a7', fontWeight: 600 }}>–</span>
                <input
                  type="number"
                  min="1"
                  max="100"
                  placeholder="Đến %"
                  value={filterMaxDiscount}
                  onChange={(e) => setFilterMaxDiscount(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                  style={{ width: '100%', padding: '8px 10px', border: '1px solid #d9deea', borderRadius: '8px', fontSize: '13.5px', background: '#fff' }}
                />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, color: '#475066', marginBottom: '6px' }}>
                Sắp xếp theo
              </label>
              <select
                value={filterSortBy}
                onChange={(e) => setFilterSortBy(e.target.value)}
                style={{ width: '100%', padding: '8px 12px', border: '1px solid #d9deea', borderRadius: '8px', fontSize: '13.5px', background: '#fff' }}
              >
                <option value="newest">Mới tạo nhất</option>
                <option value="oldest">Cũ nhất trước</option>
                <option value="end_asc">Sắp hết hạn trước</option>
                <option value="start_asc">Ngày bắt đầu sớm nhất</option>
                <option value="name_asc">Tên chương trình (A → Z)</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {/* 4. MAIN – SUBFORM SPLIT VIEW (GIỐNG MÀN HÓA ĐƠN: DANH SÁCH BÊN TRÁI + BẢNG CHI TIẾT STICKY BÊN PHẢI) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: isSplitOpen ? 'minmax(0, 1fr) 560px' : 'minmax(0, 1fr)',
          gap: '20px',
          alignItems: 'start',
        }}
      >
        {/* ========== LEFT: MAIN TABLE (DANH SÁCH CHƯƠNG TRÌNH) ========== */}
        <div
          className="card"
          style={{
            marginBottom: 0,
            minWidth: 0,
            padding: 0,
            background: '#fff',
            borderRadius: '14px',
            border: '1px solid #e3e8f2',
            overflow: 'hidden',
            boxShadow: '0 2px 6px rgba(0,0,0,0.02)',
          }}
        >
          <div style={{ overflowX: 'auto' }}>
            <table className="table" style={{ margin: 0, width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#f8f9fc', borderBottom: '1px solid #e3e8f2' }}>
                  <th style={{ width: '58px', padding: '12px 12px' }}>Mã</th>
                  <th style={{ minWidth: '170px', padding: '12px 12px' }}>Tên chương trình</th>
                  <th style={{ minWidth: '185px', padding: '12px 12px' }}>Ưu đãi bên trong</th>
                  {!isSplitOpen && (
                    <th style={{ minWidth: '185px', padding: '12px 12px', whiteSpace: 'nowrap' }}>Thời gian hiệu lực</th>
                  )}
                  <th style={{ minWidth: '110px', padding: '12px 12px' }}>Trạng thái</th>
                  <th style={{ width: '68px', padding: '12px 10px', textAlign: 'center' }}>Bật</th>
                  {!isSplitOpen && (
                    <th style={{ width: '72px', padding: '12px 12px', textAlign: 'right' }}>Xóa</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={isSplitOpen ? 5 : 7} style={{ padding: '40px', textAlign: 'center', color: '#8a93a7' }}>
                      Đang nạp dữ liệu khuyến mãi...
                    </td>
                  </tr>
                ) : promotions.length === 0 ? (
                  <tr>
                    <td colSpan={isSplitOpen ? 5 : 7} style={{ padding: '50px', textAlign: 'center', color: '#8a93a7' }}>
                      <div style={{ fontWeight: 600, fontSize: '15px' }}>Không tìm thấy chương trình khuyến mãi nào</div>
                      <div style={{ fontSize: '13px', marginTop: '4px', color: '#adb5bd' }}>Bấm &quot;+ Tạo chương trình mới&quot; để bắt đầu</div>
                    </td>
                  </tr>
                ) : (
                  promotions.map((p) => {
                    const pCount = Number(p.productsCount ?? 0);
                    const tCount = Number(p.tiersCount ?? 0);
                    const vCount = Number(p.vouchersCount ?? 0);
                    const isSelected = selectedPromoId === p.promotionId;

                    let statusBadge = { bg: '#eef1f7', text: '#5b6479', label: 'Kết thúc' };
                    if (p.status === 'RUNNING') statusBadge = { bg: '#e3f7ec', text: '#168a4f', label: 'Đang chạy' };
                    else if (p.status === 'UPCOMING') statusBadge = { bg: '#e7f5ff', text: '#1971c2', label: 'Sắp diễn ra' };

                    return (
                      <tr
                        key={p.promotionId}
                        onClick={() => void openSidePanel(p.promotionId)}
                        style={{
                          background: isSelected ? '#eef2ff' : '#fff',
                          borderBottom: '1px solid #f0f2f8',
                          cursor: 'pointer',
                          transition: 'background 0.12s ease',
                        }}
                      >
                        <td style={{ padding: '12px', fontWeight: 700, color: isSelected ? '#2563eb' : '#8a93a7' }}>
                          #{p.promotionId}
                        </td>
                        <td style={{ padding: '12px' }}>
                          <div style={{ fontWeight: 700, color: isSelected ? '#1d4ed8' : '#1d2433', fontSize: '14px' }}>
                            {p.promotionName}
                          </div>
                          {isSplitOpen && (
                            <div style={{ fontSize: '11.5px', color: '#6b7488', marginTop: '2px' }}>
                              {formatDate(p.startDate)} → {formatDate(p.endDate)}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: '12px' }}>
                          <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                            <span style={{ padding: '2px 8px', borderRadius: '999px', fontSize: '11.5px', fontWeight: 700, background: pCount > 0 ? '#e6fcf5' : '#f1f3f9', color: pCount > 0 ? '#0ca678' : '#8a93a7' }}>
                              {pCount} SP
                            </span>
                            <span style={{ padding: '2px 8px', borderRadius: '999px', fontSize: '11.5px', fontWeight: 700, background: tCount > 0 ? '#fff4e6' : '#f1f3f9', color: tCount > 0 ? '#d9480f' : '#8a93a7' }}>
                              {tCount} bậc
                            </span>
                            <span style={{ padding: '2px 8px', borderRadius: '999px', fontSize: '11.5px', fontWeight: 700, background: vCount > 0 ? '#f3f0ff' : '#f1f3f9', color: vCount > 0 ? '#6741d9' : '#8a93a7' }}>
                              {vCount} VC
                            </span>
                          </div>
                        </td>
                        {!isSplitOpen && (
                          <td style={{ padding: '12px', fontSize: '13px', whiteSpace: 'nowrap' }}>
                            <span style={{ fontWeight: 600, color: '#2b303a' }}>{formatDate(p.startDate)}</span>
                            <span style={{ margin: '0 6px', color: '#adb5bd' }}>→</span>
                            <span style={{ fontWeight: 600, color: '#2b303a' }}>{formatDate(p.endDate)}</span>
                          </td>
                        )}
                        <td style={{ padding: '12px', whiteSpace: 'nowrap' }}>
                          <span style={{ display: 'inline-block', padding: '3px 9px', borderRadius: '999px', fontSize: '11.5px', fontWeight: 700, background: statusBadge.bg, color: statusBadge.text }}>
                            {statusBadge.label}
                          </span>
                        </td>
                        <td
                          style={{ padding: '12px 10px', textAlign: 'center' }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            checked={p.isActive}
                            onChange={() => handleToggleActive(p)}
                            style={{ width: '17px', height: '17px', accentColor: '#3b5bdb', cursor: 'pointer' }}
                          />
                        </td>
                        {!isSplitOpen && (
                          <td
                            style={{ padding: '12px', textAlign: 'right', whiteSpace: 'nowrap' }}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => handleDeletePromo(p.promotionId)}
                              className="btn btn--danger"
                              style={{ padding: '5px 10px', borderRadius: '7px', fontSize: '12.5px' }}
                              title="Xóa chương trình"
                            >
                              ✕
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* ========== RIGHT: SUBFORM PANEL (STICKY GIỐNG INVOICEDETAILPANEL) ========== */}
        {isSplitOpen && (
          <aside
            style={{
              position: 'sticky',
              top: '16px',
              maxHeight: 'calc(100vh - 32px)',
              overflowY: 'auto',
              minWidth: 0,
              width: '100%',
            }}
          >
            <div
              className="card"
              style={{
                marginBottom: 0,
                padding: '16px 18px',
                background: '#fff',
                borderRadius: '14px',
                border: '1px solid #d0d7e6',
                boxShadow: '0 6px 20px rgba(29, 36, 51, 0.08)',
              }}
            >
              {/* Header Panel: Mã chương trình + Tên + Nút đóng ✕ */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', marginBottom: '10px' }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800, color: '#1d2433' }}>
                      Chương trình #{selectedPromoId}
                    </h3>
                    {detailData && (
                      <span
                        style={{
                          padding: '2px 9px',
                          borderRadius: '999px',
                          fontSize: '11.5px',
                          fontWeight: 700,
                          background:
                            detailData.promotion.status === 'RUNNING'
                              ? '#e3f7ec'
                              : detailData.promotion.status === 'UPCOMING'
                                ? '#e7f5ff'
                                : '#eef1f7',
                          color:
                            detailData.promotion.status === 'RUNNING'
                              ? '#168a4f'
                              : detailData.promotion.status === 'UPCOMING'
                                ? '#1971c2'
                                : '#5b6479',
                        }}
                      >
                        {detailData.promotion.status === 'RUNNING'
                          ? 'Đang diễn ra'
                          : detailData.promotion.status === 'UPCOMING'
                            ? 'Sắp diễn ra'
                            : 'Đã kết thúc'}
                      </span>
                    )}
                  </div>
                  {detailData && (
                    <div style={{ fontSize: '13px', color: '#475066', fontWeight: 600, marginTop: '3px' }}>
                      {detailData.promotion.promotionName}{' '}
                      <span style={{ color: '#8a93a7', fontWeight: 500 }}>
                        ({formatDate(detailData.promotion.startDate)} → {formatDate(detailData.promotion.endDate)})
                      </span>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={closeSidePanel}
                  className="btn btn--ghost"
                  style={{ padding: '4px 10px', fontSize: '15px', lineHeight: 1, flexShrink: 0 }}
                  title="Đóng bảng chi tiết"
                >
                  ✕
                </button>
              </div>

              {/* Thanh Tab gạch chân giống InvoiceDetailPanel */}
              <div style={{ display: 'flex', gap: '2px', borderBottom: '1px solid #e5e7eb', marginBottom: '14px', overflowX: 'auto' }}>
                {(
                  [
                    ['INFO', 'Thông tin'],
                    ['PRODUCT', `Sản phẩm (${detailData?.products.length ?? 0})`],
                    ['INVOICE', `Bậc HĐ (${detailData?.tiers.length ?? 0})`],
                    ['VOUCHER', `Voucher (${detailData?.vouchers.total ?? 0})`],
                  ] as const
                ).map(([key, label]) => {
                  const active = activeTab === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setActiveTab(key)}
                      style={{
                        background: 'none',
                        border: 'none',
                        borderBottom: active ? '2px solid #2563eb' : '2px solid transparent',
                        padding: '8px 11px',
                        cursor: 'pointer',
                        fontSize: '13px',
                        fontWeight: active ? 700 : 500,
                        color: active ? '#2563eb' : '#4b5563',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              {detailLoading || !detailData ? (
                <div style={{ padding: '36px 16px', textAlign: 'center', color: '#8a93a7', fontSize: '13.5px' }}>
                  Đang tải dữ liệu chương trình...
                </div>
              ) : (
                <>
                  {/* ===== TAB 1: THÔNG TIN CHƯƠNG TRÌNH (MAIN FORM + TỔNG HỢP ƯU ĐÃI ĐANG CÓ) ===== */}
                  {activeTab === 'INFO' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                      <form onSubmit={handleSaveMainForm} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, color: '#475066', marginBottom: '5px' }}>
                            Tên chương trình khuyến mãi:
                          </label>
                          <input
                            type="text"
                            required
                            value={mainForm.promotionName}
                            onChange={(e) => setMainForm({ ...mainForm, promotionName: e.target.value })}
                            style={{
                              width: '100%',
                              padding: '8px 11px',
                              border: '1px solid #d9deea',
                              borderRadius: '8px',
                              fontSize: '13.5px',
                              fontWeight: 600,
                            }}
                          />
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                          <div>
                            <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, color: '#475066', marginBottom: '5px' }}>
                              Ngày bắt đầu:
                            </label>
                            <input
                              type="date"
                              required
                              value={mainForm.startDate}
                              onChange={(e) => setMainForm({ ...mainForm, startDate: e.target.value })}
                              style={{ width: '100%', padding: '8px 10px', border: '1px solid #d9deea', borderRadius: '8px', fontSize: '13.5px' }}
                            />
                          </div>
                          <div>
                            <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, color: '#475066', marginBottom: '5px' }}>
                              Ngày kết thúc:
                            </label>
                            <input
                              type="date"
                              required
                              value={mainForm.endDate}
                              onChange={(e) => setMainForm({ ...mainForm, endDate: e.target.value })}
                              style={{ width: '100%', padding: '8px 10px', border: '1px solid #d9deea', borderRadius: '8px', fontSize: '13.5px' }}
                            />
                          </div>
                        </div>

                        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13.5px', fontWeight: 600, color: '#1d2433', cursor: 'pointer', padding: '4px 0' }}>
                          <input
                            type="checkbox"
                            checked={mainForm.isActive}
                            onChange={(e) => setMainForm({ ...mainForm, isActive: e.target.checked })}
                            style={{ width: '16px', height: '16px', accentColor: '#2563eb' }}
                          />
                          Đang kích hoạt chương trình
                        </label>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', paddingTop: '8px', borderTop: '1px solid #eef1f7' }}>
                          <button
                            type="button"
                            onClick={() => handleDeletePromo(detailData.promotion.promotionId)}
                            className="btn btn--danger"
                            style={{ padding: '7px 14px', borderRadius: '8px', fontSize: '13px', fontWeight: 700 }}
                          >
                            Xóa chương trình
                          </button>
                          <button
                            type="submit"
                            disabled={savingMain}
                            className="btn btn--primary"
                            style={{ padding: '8px 18px', borderRadius: '8px', fontSize: '13.5px', fontWeight: 700 }}
                          >
                            {savingMain ? 'Đang lưu...' : 'Lưu thay đổi'}
                          </button>
                        </div>
                      </form>

                      {/* TỔNG HỢP CÁC KHUYẾN MÃI ĐANG CÓ TRONG CHƯƠNG TRÌNH (1 BẢNG DUY NHẤT, CÓ NÚT XÓA TRỰC TIẾP) */}
                      <div style={{ borderTop: '1px solid #e5e7eb', paddingTop: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                          <div style={{ fontSize: '13.5px', fontWeight: 800, color: '#1d2433' }}>
                            Khuyến mãi đang có ({detailData.products.length + detailData.tiers.length + (detailData.vouchers?.items.length ?? 0)})
                          </div>
                        </div>

                        <div style={{ overflowX: 'auto', border: '1px solid #e3e8f2', borderRadius: '10px' }}>
                          <table className="table" style={{ margin: 0, fontSize: '12.5px' }}>
                            <thead>
                              <tr style={{ background: '#f8f9fc' }}>
                                <th style={{ width: '82px', padding: '8px 10px' }}>Loại</th>
                                <th style={{ padding: '8px 8px' }}>Áp dụng</th>
                                <th style={{ padding: '8px 8px', textAlign: 'center' }}>Mức giảm</th>
                                <th style={{ width: '48px', padding: '8px 6px', textAlign: 'center' }}>Xóa</th>
                              </tr>
                            </thead>
                            <tbody>
                              {detailData.products.length === 0 &&
                              detailData.tiers.length === 0 &&
                              (detailData.vouchers?.items || []).length === 0 ? (
                                <tr>
                                  <td colSpan={4} style={{ padding: '22px', textAlign: 'center', color: '#8a93a7' }}>
                                    Chưa có ưu đãi nào. Chọn tab <strong>Sản phẩm</strong>, <strong>Bậc HĐ</strong> hoặc <strong>Voucher</strong> để thêm.
                                  </td>
                                </tr>
                              ) : (
                                <>
                                  {detailData.products.map((p) => (
                                    <tr key={`prod-${p.productId}`}>
                                      <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>
                                        <span style={{ display: 'inline-block', padding: '2px 7px', borderRadius: '999px', fontSize: '11px', fontWeight: 700, background: '#e6fcf5', color: '#0ca678' }}>
                                          Sản phẩm
                                        </span>
                                      </td>
                                      <td style={{ padding: '8px 8px' }}>
                                        <div style={{ fontWeight: 600, color: '#1d2433' }}>
                                          #{p.productId} · {p.productName}
                                        </div>
                                        <div style={{ fontSize: '11px', color: '#8a93a7' }}>
                                          <span style={{ textDecoration: 'line-through' }}>{formatVnd(p.currentPrice)}</span> →{' '}
                                          <strong style={{ color: '#0ca678' }}>{formatVnd(p.salePrice)}</strong>
                                        </div>
                                      </td>
                                      <td style={{ padding: '8px 8px', textAlign: 'center' }}>
                                        {renderDiscountBadge(p, 'product')}
                                      </td>
                                      <td style={{ padding: '8px 6px', textAlign: 'center' }}>
                                        <button
                                          type="button"
                                          onClick={() => handleRemoveProduct(p.productId)}
                                          style={{
                                            padding: '4px 8px',
                                            borderRadius: '6px',
                                            fontSize: '11.5px',
                                            fontWeight: 700,
                                            border: '1px solid #fca5a5',
                                            background: '#fef2f2',
                                            color: '#b91c1c',
                                            cursor: 'pointer',
                                          }}
                                          title="Xóa sản phẩm khuyến mãi"
                                        >
                                          ✕
                                        </button>
                                      </td>
                                    </tr>
                                  ))}

                                  {detailData.tiers.map((t) => (
                                    <tr key={`tier-${t.minInvoiceAmount}`}>
                                      <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>
                                        <span style={{ display: 'inline-block', padding: '2px 7px', borderRadius: '999px', fontSize: '11px', fontWeight: 700, background: '#fff4e6', color: '#d9480f' }}>
                                          Bậc HĐ
                                        </span>
                                      </td>
                                      <td style={{ padding: '8px 8px', fontWeight: 600, color: '#1d2433' }}>
                                        Đơn từ <span style={{ color: '#d9480f' }}>{formatVnd(t.minInvoiceAmount)}</span>
                                      </td>
                                      <td style={{ padding: '8px 8px', textAlign: 'center' }}>
                                        {renderDiscountBadge(t, 'invoice')}
                                      </td>
                                      <td style={{ padding: '8px 6px', textAlign: 'center' }}>
                                        <button
                                          type="button"
                                          onClick={() => handleRemoveTier(t.minInvoiceAmount)}
                                          style={{
                                            padding: '4px 8px',
                                            borderRadius: '6px',
                                            fontSize: '11.5px',
                                            fontWeight: 700,
                                            border: '1px solid #fca5a5',
                                            background: '#fef2f2',
                                            color: '#b91c1c',
                                            cursor: 'pointer',
                                          }}
                                          title="Xóa bậc hóa đơn"
                                        >
                                          ✕
                                        </button>
                                      </td>
                                    </tr>
                                  ))}

                                  {(detailData.vouchers?.items || []).map((v) => (
                                    <tr key={`vc-${v.voucherCode}`}>
                                      <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>
                                        <span style={{ display: 'inline-block', padding: '2px 7px', borderRadius: '999px', fontSize: '11px', fontWeight: 700, background: '#f3f0ff', color: '#6741d9' }}>
                                          Voucher
                                        </span>
                                      </td>
                                      <td style={{ padding: '8px 8px' }}>
                                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                                          <code style={{ background: '#f1f3f9', padding: '2px 6px', borderRadius: '5px', fontWeight: 700, fontSize: '11.5px', color: '#1d2433', border: '1px solid #e3e8f2' }}>
                                            {v.voucherCode}
                                          </code>
                                          <button
                                            type="button"
                                            onClick={() => navigator.clipboard.writeText(v.voucherCode)}
                                            title="Sao chép mã"
                                            style={{
                                              padding: '1px 5px',
                                              borderRadius: '4px',
                                              border: '1px solid #d9deea',
                                              background: '#fff',
                                              color: '#475066',
                                              fontSize: '10.5px',
                                              fontWeight: 600,
                                              cursor: 'pointer',
                                            }}
                                          >
                                            Copy
                                          </button>
                                          <span style={{ fontSize: '11px', color: '#6b7488' }}>
                                            ({v.usedCount}/{v.usageLimit ?? '∞'})
                                          </span>
                                        </div>
                                      </td>
                                      <td style={{ padding: '8px 8px', textAlign: 'center' }}>
                                        {renderDiscountBadge(v, 'voucher')}
                                      </td>
                                      <td style={{ padding: '8px 6px', textAlign: 'center' }}>
                                        <button
                                          type="button"
                                          onClick={() => handleRemoveVoucher(v)}
                                          style={{
                                            padding: '4px 8px',
                                            borderRadius: '6px',
                                            fontSize: '11.5px',
                                            fontWeight: 700,
                                            border: '1px solid #fca5a5',
                                            background: '#fef2f2',
                                            color: '#b91c1c',
                                            cursor: 'pointer',
                                          }}
                                          title="Xóa mã voucher"
                                        >
                                          ✕
                                        </button>
                                      </td>
                                    </tr>
                                  ))}
                                </>
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* ===== TAB 2: SUBFORM SẢN PHẨM (% CÓ TỐI ĐA + TIỀN CỐ ĐỊNH) ===== */}
                  {activeTab === 'PRODUCT' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      <div
                        style={{
                          background: '#f8f9fc',
                          padding: '12px',
                          borderRadius: '10px',
                          border: '1px solid #e3e8f2',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '10px',
                        }}
                      >
                        <div ref={productPickerRef} style={{ position: 'relative' }}>
                          <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#475066', marginBottom: '4px' }}>
                            Chọn sản phẩm áp dụng (gõ tên hoặc mã SP để tìm):
                          </label>
                          <div style={{ position: 'relative' }}>
                            <input
                              type="text"
                              placeholder="Nhập tên sản phẩm hoặc mã (VD: 12, Nike...)"
                              value={productSearchQuery}
                              onFocus={() => setProductDropdownOpen(true)}
                              onChange={(e) => {
                                setProductSearchQuery(e.target.value);
                                setSelectedProductId('');
                                setProductDropdownOpen(true);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') setProductDropdownOpen(false);
                              }}
                              style={{
                                width: '100%',
                                padding: '8px 32px 8px 10px',
                                border: productDropdownOpen ? '1px solid #3b5bdb' : '1px solid #d9deea',
                                borderRadius: '8px',
                                fontSize: '13px',
                                background: '#fff',
                                outline: 'none',
                                fontWeight: selectedProductId !== '' ? 600 : 400,
                              }}
                            />
                            {productSearchQuery ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setProductSearchQuery('');
                                  setSelectedProductId('');
                                  setProductDropdownOpen(true);
                                }}
                                title="Xóa lựa chọn"
                                style={{
                                  position: 'absolute',
                                  right: '8px',
                                  top: '50%',
                                  transform: 'translateY(-50%)',
                                  background: 'none',
                                  border: 'none',
                                  color: '#8a93a7',
                                  cursor: 'pointer',
                                  fontSize: '13px',
                                  padding: '2px 4px',
                                }}
                              >
                                ✕
                              </button>
                            ) : (
                              <span
                                onClick={() => setProductDropdownOpen((prev) => !prev)}
                                style={{
                                  position: 'absolute',
                                  right: '10px',
                                  top: '50%',
                                  transform: 'translateY(-50%)',
                                  color: '#8a93a7',
                                  fontSize: '11px',
                                  cursor: 'pointer',
                                  userSelect: 'none',
                                }}
                              >
                                {productDropdownOpen ? '▲' : '▼'}
                              </span>
                            )}
                          </div>

                          {productDropdownOpen && (
                            <div
                              style={{
                                position: 'absolute',
                                top: 'calc(100% + 4px)',
                                left: 0,
                                right: 0,
                                zIndex: 30,
                                background: '#fff',
                                border: '1px solid #d0d7e6',
                                borderRadius: '10px',
                                boxShadow: '0 8px 24px rgba(29, 36, 51, 0.14)',
                                maxHeight: '240px',
                                overflowY: 'auto',
                              }}
                            >
                              {productSearchLoading && (
                                <div style={{ padding: '8px 12px', fontSize: '12px', color: '#6b7488', borderBottom: '1px solid #f0f2f8' }}>
                                  Đang tìm thêm sản phẩm...
                                </div>
                              )}
                              {filteredProducts.length === 0 ? (
                                <div style={{ padding: '14px 12px', textAlign: 'center', fontSize: '12.5px', color: '#8a93a7' }}>
                                  Không tìm thấy sản phẩm khớp &quot;{productSearchQuery}&quot;
                                </div>
                              ) : (
                                filteredProducts.map((prod) => {
                                  const alreadyAdded = existingProductIds.has(prod.productId);
                                  const isPicked = selectedProductId === prod.productId;
                                  return (
                                    <button
                                      key={prod.productId}
                                      type="button"
                                      disabled={alreadyAdded}
                                      onClick={() => {
                                        setSelectedProductId(prod.productId);
                                        setProductSearchQuery(`#${prod.productId} · ${prod.productName}`);
                                        setProductDropdownOpen(false);
                                      }}
                                      style={{
                                        width: '100%',
                                        textAlign: 'left',
                                        padding: '8px 11px',
                                        border: 0,
                                        borderBottom: '1px solid #f1f3f9',
                                        background: isPicked ? '#eef2ff' : alreadyAdded ? '#f8f9fc' : '#fff',
                                        cursor: alreadyAdded ? 'not-allowed' : 'pointer',
                                        opacity: alreadyAdded ? 0.6 : 1,
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'center',
                                        gap: '8px',
                                        fontSize: '12.5px',
                                      }}
                                    >
                                      <div style={{ minWidth: 0, flex: 1 }}>
                                        <span style={{ fontWeight: 700, color: '#3b5bdb', marginRight: '6px' }}>
                                          #{prod.productId}
                                        </span>
                                        <span style={{ fontWeight: 600, color: '#1d2433' }}>{prod.productName}</span>
                                      </div>
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                                        <span style={{ color: '#6b7488', fontWeight: 600, whiteSpace: 'nowrap' }}>
                                          {formatVnd(prod.currentPrice)}
                                        </span>
                                        {alreadyAdded && (
                                          <span
                                            style={{
                                              fontSize: '10.5px',
                                              fontWeight: 700,
                                              padding: '1px 6px',
                                              borderRadius: '999px',
                                              background: '#e3f7ec',
                                              color: '#168a4f',
                                            }}
                                          >
                                            Đã có
                                          </span>
                                        )}
                                      </div>
                                    </button>
                                  );
                                })
                              )}
                            </div>
                          )}
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                          <div>
                            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#475066', marginBottom: '4px' }}>
                              Kiểu giảm giá:
                            </label>
                            <select
                              value={productDiscountType}
                              onChange={(e) => setProductDiscountType(e.target.value as DiscountType)}
                              style={{ width: '100%', padding: '8px 10px', border: '1px solid #d9deea', borderRadius: '8px', fontSize: '13px', background: '#fff', fontWeight: 600 }}
                            >
                              <option value="PERCENT">Theo % (có tối đa)</option>
                              <option value="FIXED">Theo số tiền (VNĐ)</option>
                            </select>
                          </div>

                          {productDiscountType === 'PERCENT' ? (
                            <div>
                              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#475066', marginBottom: '4px' }}>
                                Phần trăm giảm (%):
                              </label>
                              <input
                                type="number"
                                min="1"
                                max="100"
                                value={productDiscountPct}
                                onChange={(e) => setProductDiscountPct(Number(e.target.value))}
                                style={{ width: '100%', padding: '8px 10px', border: '1px solid #d9deea', borderRadius: '8px', fontSize: '13px', fontWeight: 700 }}
                              />
                            </div>
                          ) : (
                            <div>
                              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#475066', marginBottom: '4px' }}>
                                Số tiền giảm (VNĐ):
                              </label>
                              <input
                                type="number"
                                min="1000"
                                step="10000"
                                value={productFixedAmount}
                                onChange={(e) => setProductFixedAmount(Number(e.target.value))}
                                style={{ width: '100%', padding: '8px 10px', border: '1px solid #d9deea', borderRadius: '8px', fontSize: '13px', fontWeight: 700 }}
                              />
                            </div>
                          )}
                        </div>

                        {productDiscountType === 'PERCENT' && (
                          <div>
                            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#475066', marginBottom: '4px' }}>
                              Giảm tối đa / sản phẩm (VNĐ — để trống nếu không giới hạn):
                            </label>
                            <input
                              type="number"
                              min="1000"
                              step="10000"
                              placeholder="VD: 100000"
                              value={productMaxDiscount}
                              onChange={(e) => setProductMaxDiscount(e.target.value ? Number(e.target.value) : '')}
                              style={{ width: '100%', padding: '8px 10px', border: '1px solid #d9deea', borderRadius: '8px', fontSize: '13px', background: '#fff' }}
                            />
                          </div>
                        )}

                        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={handleAddProduct}
                            disabled={selectedProductId === ''}
                            style={{
                              padding: '9px 16px',
                              borderRadius: '8px',
                              background: selectedProductId === '' ? '#b8b0e6' : '#6741d9',
                              color: '#fff',
                              border: 0,
                              fontWeight: 700,
                              fontSize: '13.5px',
                              cursor: selectedProductId === '' ? 'not-allowed' : 'pointer',
                              boxShadow: '0 4px 12px rgba(103,65,217,0.25)',
                            }}
                          >
                            + Thêm sản phẩm giảm giá
                          </button>
                        </div>
                      </div>

                      <div style={{ overflowX: 'auto', border: '1px solid #e3e8f2', borderRadius: '10px' }}>
                        <table className="table" style={{ margin: 0, fontSize: '13px' }}>
                          <thead>
                            <tr style={{ background: '#f8f9fc' }}>
                              <th style={{ padding: '9px 10px' }}>Sản phẩm</th>
                              <th style={{ padding: '9px 8px', textAlign: 'center' }}>Mức giảm</th>
                              <th style={{ padding: '9px 10px', textAlign: 'right' }}>Giá bán</th>
                              <th style={{ width: '54px', padding: '9px 8px', textAlign: 'center' }}>Xóa</th>
                            </tr>
                          </thead>
                          <tbody>
                            {detailData.products.length === 0 ? (
                              <tr>
                                <td colSpan={4} style={{ padding: '24px', textAlign: 'center', color: '#8a93a7' }}>
                                  Chưa có sản phẩm nào trong chương trình này.
                                </td>
                              </tr>
                            ) : (
                              detailData.products.map((p) => (
                                <tr key={p.productId}>
                                  <td style={{ padding: '9px 10px' }}>
                                    <div style={{ fontWeight: 600, color: '#1d2433' }}>{p.productName}</div>
                                    <div style={{ fontSize: '11.5px', color: '#8a93a7' }}>
                                      #{p.productId} · <span style={{ textDecoration: 'line-through' }}>{formatVnd(p.currentPrice)}</span>
                                    </div>
                                  </td>
                                  <td style={{ padding: '9px 8px', textAlign: 'center' }}>
                                    {renderDiscountBadge(p, 'product')}
                                  </td>
                                  <td style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 800, color: '#0ca678', whiteSpace: 'nowrap' }}>
                                    {formatVnd(p.salePrice)}
                                  </td>
                                  <td style={{ padding: '9px 8px', textAlign: 'center' }}>
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveProduct(p.productId)}
                                      style={{
                                        padding: '4px 9px',
                                        borderRadius: '6px',
                                        fontSize: '12px',
                                        fontWeight: 700,
                                        border: '1px solid #fca5a5',
                                        background: '#fef2f2',
                                        color: '#b91c1c',
                                        cursor: 'pointer',
                                      }}
                                      title="Xóa sản phẩm khỏi chương trình"
                                    >
                                      ✕
                                    </button>
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* ===== TAB 3: SUBFORM BẬC HÓA ĐƠN (% CÓ TỐI ĐA + TIỀN CỐ ĐỊNH) ===== */}
                  {activeTab === 'INVOICE' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      <div
                        style={{
                          background: '#f8f9fc',
                          padding: '12px',
                          borderRadius: '10px',
                          border: '1px solid #e3e8f2',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '10px',
                        }}
                      >
                        <div>
                          <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#475066', marginBottom: '4px' }}>
                            Mức tổng tiền hóa đơn tối thiểu (VNĐ):
                          </label>
                          <input
                            type="number"
                            step="50000"
                            min="0"
                            value={tierMinAmount}
                            onChange={(e) => setTierMinAmount(Number(e.target.value))}
                            style={{ width: '100%', padding: '8px 10px', border: '1px solid #d9deea', borderRadius: '8px', fontSize: '13.5px', fontWeight: 700, background: '#fff' }}
                          />
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                          <div>
                            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#475066', marginBottom: '4px' }}>
                              Kiểu giảm giá:
                            </label>
                            <select
                              value={tierDiscountType}
                              onChange={(e) => setTierDiscountType(e.target.value as DiscountType)}
                              style={{ width: '100%', padding: '8px 10px', border: '1px solid #d9deea', borderRadius: '8px', fontSize: '13px', background: '#fff', fontWeight: 600 }}
                            >
                              <option value="PERCENT">Theo % (có tối đa)</option>
                              <option value="FIXED">Theo số tiền (VNĐ)</option>
                            </select>
                          </div>

                          {tierDiscountType === 'PERCENT' ? (
                            <div>
                              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#475066', marginBottom: '4px' }}>
                                Phần trăm giảm (%):
                              </label>
                              <input
                                type="number"
                                min="1"
                                max="100"
                                value={tierDiscountPct}
                                onChange={(e) => setTierDiscountPct(Number(e.target.value))}
                                style={{ width: '100%', padding: '8px 10px', border: '1px solid #d9deea', borderRadius: '8px', fontSize: '13px', fontWeight: 700 }}
                              />
                            </div>
                          ) : (
                            <div>
                              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#475066', marginBottom: '4px' }}>
                                Số tiền giảm (VNĐ):
                              </label>
                              <input
                                type="number"
                                min="1000"
                                step="10000"
                                value={tierFixedAmount}
                                onChange={(e) => setTierFixedAmount(Number(e.target.value))}
                                style={{ width: '100%', padding: '8px 10px', border: '1px solid #d9deea', borderRadius: '8px', fontSize: '13px', fontWeight: 700 }}
                              />
                            </div>
                          )}
                        </div>

                        {tierDiscountType === 'PERCENT' && (
                          <div>
                            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#475066', marginBottom: '4px' }}>
                              Giảm tối đa (VNĐ — để trống nếu không giới hạn):
                            </label>
                            <input
                              type="number"
                              min="1000"
                              step="10000"
                              placeholder="VD: 100000"
                              value={tierMaxDiscount}
                              onChange={(e) => setTierMaxDiscount(e.target.value ? Number(e.target.value) : '')}
                              style={{ width: '100%', padding: '8px 10px', border: '1px solid #d9deea', borderRadius: '8px', fontSize: '13px', background: '#fff' }}
                            />
                          </div>
                        )}

                        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            onClick={handleAddTier}
                            className="btn btn--primary"
                            style={{ padding: '8px 14px', borderRadius: '8px', background: '#d9480f', fontSize: '13px', fontWeight: 700 }}
                          >
                            + Thêm bậc hóa đơn
                          </button>
                        </div>
                      </div>

                      <div style={{ overflowX: 'auto', border: '1px solid #e3e8f2', borderRadius: '10px' }}>
                        <table className="table" style={{ margin: 0, fontSize: '13px' }}>
                          <thead>
                            <tr style={{ background: '#f8f9fc' }}>
                              <th style={{ padding: '9px 10px' }}>Điều kiện đơn hàng</th>
                              <th style={{ padding: '9px 8px', textAlign: 'center' }}>Mức giảm</th>
                              <th style={{ width: '54px', padding: '9px 8px', textAlign: 'center' }}>Xóa</th>
                            </tr>
                          </thead>
                          <tbody>
                            {detailData.tiers.length === 0 ? (
                              <tr>
                                <td colSpan={3} style={{ padding: '24px', textAlign: 'center', color: '#8a93a7' }}>
                                  Chưa có bậc giảm giá hóa đơn nào.
                                </td>
                              </tr>
                            ) : (
                              detailData.tiers.map((t) => (
                                <tr key={t.minInvoiceAmount}>
                                  <td style={{ padding: '10px', fontWeight: 600 }}>
                                    Đơn từ <span style={{ color: '#d9480f' }}>{formatVnd(t.minInvoiceAmount)}</span>
                                  </td>
                                  <td style={{ padding: '10px 8px', textAlign: 'center' }}>
                                    {renderDiscountBadge(t, 'invoice')}
                                  </td>
                                  <td style={{ padding: '10px 8px', textAlign: 'center' }}>
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveTier(t.minInvoiceAmount)}
                                      style={{
                                        padding: '4px 9px',
                                        borderRadius: '6px',
                                        fontSize: '12px',
                                        fontWeight: 700,
                                        border: '1px solid #fca5a5',
                                        background: '#fef2f2',
                                        color: '#b91c1c',
                                        cursor: 'pointer',
                                      }}
                                      title="Xóa bậc hóa đơn"
                                    >
                                      ✕
                                    </button>
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* ===== TAB 4: SUBFORM VOUCHER (HỆ THỐNG TỰ RANDOM HOÀN TOÀN · NHIỀU TK DÙNG CHUNG · MỖI TK 1 LẦN) ===== */}
                  {activeTab === 'VOUCHER' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      {/* Form tạo voucher (hệ thống tự sinh mã random) */}
                      <div
                        style={{
                          background: '#f8f9fc',
                          padding: '12px',
                          borderRadius: '10px',
                          border: '1px solid #e3e8f2',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '10px',
                        }}
                      >
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                          <div>
                            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#475066', marginBottom: '4px' }}>
                              Kiểu giảm giá:
                            </label>
                            <select
                              value={singleDiscountType}
                              onChange={(e) => setSingleDiscountType(e.target.value as DiscountType)}
                              style={{ width: '100%', padding: '8px 10px', border: '1px solid #d9deea', borderRadius: '8px', fontSize: '13px', background: '#fff', fontWeight: 600 }}
                            >
                              <option value="PERCENT">Theo % (có tối đa)</option>
                              <option value="FIXED">Theo số tiền (VNĐ)</option>
                            </select>
                          </div>

                          {singleDiscountType === 'PERCENT' ? (
                            <div>
                              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#475066', marginBottom: '4px' }}>
                                Phần trăm giảm (%):
                              </label>
                              <input
                                type="number"
                                min="1"
                                max="100"
                                value={singleVoucherPct}
                                onChange={(e) => setSingleVoucherPct(Number(e.target.value))}
                                style={{ width: '100%', padding: '8px 10px', border: '1px solid #d9deea', borderRadius: '8px', fontSize: '13px', fontWeight: 700 }}
                              />
                            </div>
                          ) : (
                            <div>
                              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#475066', marginBottom: '4px' }}>
                                Số tiền giảm cố định (VNĐ):
                              </label>
                              <input
                                type="number"
                                min="1000"
                                step="10000"
                                value={singleFixedAmount}
                                onChange={(e) => setSingleFixedAmount(Number(e.target.value))}
                                style={{ width: '100%', padding: '8px 10px', border: '1px solid #d9deea', borderRadius: '8px', fontSize: '13px', fontWeight: 700 }}
                              />
                            </div>
                          )}
                        </div>

                        {singleDiscountType === 'PERCENT' && (
                          <div>
                            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#475066', marginBottom: '4px' }}>
                              Giảm tối đa (VNĐ — để trống nếu không giới hạn):
                            </label>
                            <input
                              type="number"
                              min="1000"
                              step="10000"
                              placeholder="VD: 100000"
                              value={singleMaxDiscount}
                              onChange={(e) => setSingleMaxDiscount(e.target.value ? Number(e.target.value) : '')}
                              style={{ width: '100%', padding: '8px 10px', border: '1px solid #d9deea', borderRadius: '8px', fontSize: '13px', background: '#fff' }}
                            />
                          </div>
                        )}

                        <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-end' }}>
                          <div style={{ flex: 1 }}>
                            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#475066', marginBottom: '4px' }}>
                              Tổng lượt dùng toàn shop (mỗi TK 1 lần):
                            </label>
                            <input
                              type="number"
                              min="1"
                              placeholder="Để trống = không giới hạn"
                              value={singleVoucherLimit}
                              onChange={(e) => setSingleVoucherLimit(e.target.value ? Number(e.target.value) : '')}
                              style={{ width: '100%', padding: '8px 10px', border: '1px solid #d9deea', borderRadius: '8px', fontSize: '13px', background: '#fff' }}
                            />
                          </div>
                          <button
                            type="button"
                            onClick={handleCreateSingleVoucher}
                            className="btn btn--primary"
                            style={{ padding: '8px 14px', borderRadius: '8px', background: '#6741d9', fontSize: '13px', fontWeight: 700, whiteSpace: 'nowrap' }}
                          >
                            + Tạo voucher tự động
                          </button>
                        </div>

                        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={() => {
                              setGeneratedBatchCodes([]);
                              setIsBatchModalOpen(true);
                            }}
                            style={{
                              padding: '9px 16px',
                              borderRadius: '8px',
                              background: '#fff',
                              color: '#6741d9',
                              border: '1px solid #6741d9',
                              fontWeight: 700,
                              fontSize: '13px',
                              cursor: 'pointer',
                            }}
                          >
                            Sinh hàng loạt voucher tự động
                          </button>
                        </div>
                      </div>

                      {lastCreatedVoucherCode && (
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '8px',
                            background: '#e3f7ec',
                            border: '1px solid #a7f3d0',
                            padding: '8px 12px',
                            borderRadius: '8px',
                            color: '#168a4f',
                            fontSize: '12.5px',
                          }}
                        >
                          <div>
                            Mã mới:{' '}
                            <code style={{ background: '#fff', padding: '2px 7px', borderRadius: '5px', fontWeight: 800, color: '#1d2433' }}>
                              {lastCreatedVoucherCode}
                            </code>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(lastCreatedVoucherCode);
                              alert(`Đã sao chép mã ${lastCreatedVoucherCode}`);
                            }}
                            style={{
                              padding: '4px 10px',
                              borderRadius: '6px',
                              border: '1px solid #168a4f',
                              background: '#fff',
                              color: '#168a4f',
                              fontWeight: 700,
                              fontSize: '11.5px',
                              cursor: 'pointer',
                            }}
                          >
                            Copy
                          </button>
                        </div>
                      )}

                      <div style={{ overflowX: 'auto', border: '1px solid #e3e8f2', borderRadius: '10px' }}>
                        <table className="table" style={{ margin: 0, fontSize: '12.5px' }}>
                          <thead>
                            <tr style={{ background: '#f8f9fc' }}>
                              <th style={{ padding: '9px 10px' }}>Mã Voucher</th>
                              <th style={{ padding: '9px 8px', textAlign: 'center' }}>Mức giảm</th>
                              <th style={{ padding: '9px 8px', textAlign: 'center' }}>Lượt / TT</th>
                              <th style={{ width: '54px', padding: '9px 8px', textAlign: 'center' }}>Xóa</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(detailData.vouchers?.items || []).length === 0 ? (
                              <tr>
                                <td colSpan={4} style={{ padding: '24px', textAlign: 'center', color: '#8a93a7' }}>
                                  Chưa có mã voucher nào.
                                </td>
                              </tr>
                            ) : (
                              detailData.vouchers.items.map((v) => (
                                <tr key={v.voucherCode}>
                                  <td style={{ padding: '9px 10px' }}>
                                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                                      <code
                                        style={{
                                          background: '#f1f3f9',
                                          padding: '3px 7px',
                                          borderRadius: '5px',
                                          fontSize: '12px',
                                          fontWeight: 700,
                                          color: '#1d2433',
                                          border: '1px solid #e3e8f2',
                                        }}
                                      >
                                        {v.voucherCode}
                                      </code>
                                      <button
                                        type="button"
                                        onClick={() => navigator.clipboard.writeText(v.voucherCode)}
                                        title="Sao chép mã"
                                        style={{
                                          padding: '2px 6px',
                                          borderRadius: '5px',
                                          border: '1px solid #d9deea',
                                          background: '#fff',
                                          color: '#475066',
                                          fontSize: '11px',
                                          fontWeight: 600,
                                          cursor: 'pointer',
                                        }}
                                      >
                                        Copy
                                      </button>
                                    </div>
                                  </td>
                                  <td style={{ padding: '9px 8px', textAlign: 'center' }}>
                                    {renderDiscountBadge(v, 'voucher')}
                                  </td>
                                  <td style={{ padding: '9px 8px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                                    <div style={{ fontWeight: 700 }}>
                                      {v.usedCount} / <span style={{ color: '#8a93a7' }}>{v.usageLimit ?? '∞'}</span>
                                    </div>
                                    <div style={{ fontSize: '11px', fontWeight: 600 }}>
                                      {v.usageLimit !== null && v.usedCount >= v.usageLimit ? (
                                        <span style={{ color: '#f59f00' }}>Hết lượt</span>
                                      ) : (
                                        <span style={{ color: '#168a4f' }}>Khả dụng</span>
                                      )}
                                    </div>
                                  </td>
                                  <td style={{ padding: '9px 8px', textAlign: 'center' }}>
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveVoucher(v)}
                                      style={{
                                        padding: '4px 9px',
                                        borderRadius: '6px',
                                        fontSize: '12px',
                                        fontWeight: 700,
                                        border: '1px solid #fca5a5',
                                        background: '#fef2f2',
                                        color: '#b91c1c',
                                        cursor: 'pointer',
                                      }}
                                      title="Xóa mã voucher khỏi chương trình"
                                    >
                                      ✕
                                    </button>
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* 5. MODAL TẠO CHƯƠNG TRÌNH KHUYẾN MÃI MỚI */}
      {isCreateModalOpen && (
        <div className="modal-overlay" onClick={() => setIsCreateModalOpen(false)}>
          <div className="modal" style={{ maxWidth: '500px' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h2 className="modal__title" style={{ margin: 0 }}>
                Tạo chương trình khuyến mãi mới
              </h2>
              <button
                type="button"
                onClick={() => setIsCreateModalOpen(false)}
                style={{ background: 'none', border: 0, fontSize: '18px', cursor: 'pointer', color: '#8a93a7' }}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreatePromo} className="form">
              <div className="field">
                <label>Tên chương trình khuyến mãi:</label>
                <input
                  type="text"
                  required
                  placeholder="Ví dụ: Khuyến mãi Tết 2026"
                  value={createForm.promotionName}
                  onChange={(e) => setCreateForm({ ...createForm, promotionName: e.target.value })}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div className="field">
                  <label>Ngày bắt đầu:</label>
                  <input
                    type="date"
                    required
                    value={createForm.startDate}
                    onChange={(e) => setCreateForm({ ...createForm, startDate: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>Ngày kết thúc:</label>
                  <input
                    type="date"
                    required
                    value={createForm.endDate}
                    onChange={(e) => setCreateForm({ ...createForm, endDate: e.target.value })}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '4px 0' }}>
                <input
                  type="checkbox"
                  id="activeCreateCheck"
                  checked={createForm.isActive}
                  onChange={(e) => setCreateForm({ ...createForm, isActive: e.target.checked })}
                  style={{ width: '16px', height: '16px', accentColor: '#3b5bdb' }}
                />
                <label htmlFor="activeCreateCheck" style={{ fontSize: '14px', fontWeight: 600, cursor: 'pointer' }}>
                  Kích hoạt chương trình ngay
                </label>
              </div>

              <p style={{ margin: '4px 0', fontSize: '12.5px', color: '#6b7488' }}>
                Sau khi tạo, bảng chi tiết (Main–Subform) sẽ mở ngay bên phải để bạn thêm giảm giá sản phẩm, bậc hóa đơn và voucher.
              </p>

              <div className="form__actions" style={{ marginTop: '14px' }}>
                <button type="button" onClick={() => setIsCreateModalOpen(false)} className="btn btn--ghost">
                  Hủy
                </button>
                <button type="submit" className="btn btn--primary">
                  Tạo &amp; Mở chi tiết
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 7. MODAL SINH VOUCHER HÀNG LOẠT */}
      {isBatchModalOpen && (
        <div className="modal-overlay">
          <div className="modal" style={{ maxWidth: '560px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h2 className="modal__title" style={{ margin: 0 }}>
                Sinh mã Voucher hàng loạt tự động
              </h2>
              <button
                type="button"
                onClick={() => setIsBatchModalOpen(false)}
                style={{ background: 'none', border: 0, fontSize: '18px', cursor: 'pointer', color: '#8a93a7' }}
              >
                ✕
              </button>
            </div>

            {generatedBatchCodes.length === 0 ? (
              <div className="form">
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div className="field">
                    <label>Số lượng mã cần sinh:</label>
                    <input
                      type="number"
                      min="1"
                      max="500"
                      value={batchParams.count}
                      onChange={(e) => setBatchParams({ ...batchParams, count: Number(e.target.value) })}
                    />
                  </div>
                  <div className="field">
                    <label>Phần trăm giảm (%):</label>
                    <input
                      type="number"
                      min="1"
                      max="100"
                      value={batchParams.discountPercent}
                      onChange={(e) => setBatchParams({ ...batchParams, discountPercent: Number(e.target.value) })}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div className="field">
                    <label>Tiền tố mã (VD: VIP, TET):</label>
                    <input
                      type="text"
                      placeholder="Tùy chọn"
                      value={batchParams.prefix}
                      onChange={(e) => setBatchParams({ ...batchParams, prefix: e.target.value.toUpperCase() })}
                    />
                  </div>
                  <div className="field">
                    <label>Lượt dùng tối đa mỗi mã:</label>
                    <input
                      type="number"
                      min="1"
                      placeholder="1 (dùng 1 lần)"
                      value={batchParams.usageLimit ?? ''}
                      onChange={(e) =>
                        setBatchParams({
                          ...batchParams,
                          usageLimit: e.target.value ? Number(e.target.value) : null,
                        })
                      }
                    />
                  </div>
                </div>

                <p style={{ margin: '4px 0', fontSize: '12.5px', color: '#8a93a7' }}>
                  Lưu ý: Mã được tạo tự động từ bộ ký tự đã loại trừ <code>0, O, 1, I</code> để tránh nhầm lẫn khi người dùng gõ tay.
                </p>

                <div className="form__actions" style={{ marginTop: '16px' }}>
                  <button type="button" onClick={() => setIsBatchModalOpen(false)} className="btn btn--ghost">
                    Hủy
                  </button>
                  <button
                    type="button"
                    onClick={handleGenerateBatch}
                    className="btn btn--primary"
                    style={{ background: '#6741d9' }}
                  >
                    Bắt đầu sinh mã
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <div style={{ background: '#e3f7ec', color: '#168a4f', padding: '12px 16px', borderRadius: '8px', fontWeight: 700, marginBottom: '14px' }}>
                  Đã sinh thành công {generatedBatchCodes.length} mã voucher mới!
                </div>

                <div
                  style={{
                    maxHeight: '220px',
                    overflowY: 'auto',
                    background: '#f8f9fc',
                    border: '1px solid #e3e8f2',
                    borderRadius: '8px',
                    padding: '12px',
                    fontFamily: 'monospace',
                    fontSize: '13px',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))',
                    gap: '6px',
                    marginBottom: '16px',
                  }}
                >
                  {generatedBatchCodes.map((c) => (
                    <div key={c} style={{ background: '#fff', padding: '4px 8px', borderRadius: '4px', border: '1px solid #d9deea', textAlign: 'center' }}>
                      {c}
                    </div>
                  ))}
                </div>

                <div className="form__actions">
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(generatedBatchCodes.join('\n'));
                      alert('Đã sao chép tất cả các mã vào bộ nhớ tạm!');
                    }}
                    className="btn btn--ghost"
                  >
                    Sao chép tất cả mã
                  </button>
                  <button
                    onClick={() => setIsBatchModalOpen(false)}
                    className="btn btn--primary"
                  >
                    Hoàn tất
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 8. MODAL GỬI THÔNG BÁO KHUYẾN MÃI */}
      {isNotifyOpen && (
        <PromotionNotifyModal
          defaultPromotionId={selectedPromoId ?? undefined}
          onClose={() => setIsNotifyOpen(false)}
          onSent={() => undefined}
        />
      )}
    </div>
  );
}
