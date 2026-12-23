import React, { useEffect, useState, useContext } from 'react'
import { ShopContext } from '../context/ShopContext'
import Title from '../components/Title'
import axios from 'axios'
import { fetchWithTokenRefresh, safeParseJson, getAuthHeaders } from '../utils/apiUtils'
import { toast } from 'react-toastify'
import { useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { getGuestToken } from '../utils/guestSession'
import ProductImage from '../components/common/ProductImage'

const Orders = () => {
  const { backendUrl, token, guestToken, currency, refreshToken } = useContext(ShopContext);
  const navigate = useNavigate();

  const [orderData, setOrderData] = useState([]);
  const [filteredOrders, setFilteredOrders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [selectedOrderDetails, setSelectedOrderDetails] = useState(null);
  const [modalLoading, setModalLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortOrder, setSortOrder] = useState('newest');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const statusMap = {
    0: 'Pending Payment',
    1: 'Confirmed',
    2: 'Processing',
    3: 'Shipped',
    4: 'Delivered',
    5: 'Cancelled by User',
    6: 'Refunded',
    7: 'Returned',
    8: 'Payment Expired',
    9: 'Cancelled by Admin',
    10: 'Complete'
  };

  // Helper function to check if status is pending payment
  const isPendingPayment = (status) => {
    if (typeof status === 'number') {
      return status === 0;
    }
    if (typeof status === 'string') {
      const normalizedStatus = status.toLowerCase().replace(/\s+/g, '');
      return ['pendingpayment', 'pending'].includes(normalizedStatus);
    }
    return false;
  };

  // Helper function to check if status is confirmed
  const isConfirmed = (status) => {
    if (typeof status === 'number') {
      return status === 1;
    }
    if (typeof status === 'string') {
      const normalizedStatus = status.toLowerCase().replace(/\s+/g, '');
      return normalizedStatus === 'confirmed';
    }
    return false;
  };

  // Helper function to get status display text
  const getStatusDisplay = (status) => {
    if (typeof status === 'string') {
      return status;
    }
    return statusMap[status] || `Status ${status}`;
  };

  // Helper function to get status color class
  const getStatusColorClass = (status) => {
    const statusStr = typeof status === 'string' ? status.toLowerCase() : statusMap[status]?.toLowerCase() || '';

    if (statusStr.includes('delivered') || statusStr.includes('complete')) {
      return 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30';
    } else if (statusStr.includes('shipped')) {
      return 'bg-[var(--brand)]/20 text-[var(--brand-hover)] border-[var(--brand)]/40';
    } else if (statusStr.includes('cancelled') || statusStr.includes('failed') || statusStr.includes('expired')) {
      return 'bg-red-500/15 text-red-500 border-red-500/30';
    } else if (statusStr.includes('confirmed') || statusStr.includes('processing')) {
      return 'bg-amber-500/15 text-amber-500 border-amber-500/30';
    }
    return 'bg-[var(--surface-raised)] text-[var(--text-muted)] border-[var(--border)]';
  };

  const getOrderProgressLevel = (status) => {
    if (!status) return 0;
    const s = String(status).toLowerCase().replace(/\s+/g, '');
    
    // Level 1: Confirmed
    if (s === '1' || s === 'confirmed') return 1;
    // Level 2: Processing
    if (s === '2' || s === 'processing') return 2;
    // Level 3: Shipped
    if (s === '3' || s === 'shipped') return 3;
    // Level 4: Delivered
    if (s === '4' || s === 'delivered') return 4;
    // Level 5: Complete
    if (s === '10' || s === 'complete') return 5;
    
    return 0;
  };

  const getStepperSteps = (order) => {
    if (!order) return [];
    
    const s = String(order.status).toLowerCase().replace(/\s+/g, '');
    const steps = [{ label: 'Placed', icon: '📝', active: true }];

    // Branch: Payment Expired
    if (s === 'paymentexpired' || s === '8') {
      steps.push({ label: 'Payment Expired', icon: '⏰', active: true, error: true });
      steps.push({ label: 'Closed', icon: '🔒', active: true, error: true });
      return steps;
    }

    // Branch: Cancelled (User or Admin)
    if (s.includes('cancelled') || s === '5' || s === '9') {
      const isConfirmed = order.statusDisplay !== 'PendingPayment' && s !== '0' && s !== '8';
      if (isConfirmed) steps.push({ label: 'Confirmed', icon: '✅', active: true });
      steps.push({ label: 'Cancelled', icon: '🛑', active: true, error: true });
      return steps;
    }

    // Branch: Returns / Refunds
    if (s === 'returned' || s === 'refunded' || s === '6' || s === '7') {
      steps.push({ label: 'Confirmed', icon: '✅', active: true });
      steps.push({ label: 'Shipped', icon: '🚚', active: true });
      steps.push({ label: 'Delivered', icon: '🎁', active: true });
      if (s === 'returned' || s === '7') steps.push({ label: 'Returned', icon: '🔄', active: true, neutral: true });
      if (s === 'refunded' || s === '6') steps.push({ label: 'Refunded', icon: '💰', active: true, neutral: true });
      return steps;
    }

    // Happy Path
    const level = getOrderProgressLevel(order.status);
    steps.push({ label: 'Confirmed', icon: '✅', active: level >= 1 });
    steps.push({ label: 'Processing', icon: '⚙️', active: level >= 2 });
    steps.push({ label: 'Shipped', icon: '🚚', active: level >= 3 });
    steps.push({ label: 'Delivered', icon: '🎁', active: level >= 4 });
    
    if (level === 5) {
      steps.push({ label: 'Complete', icon: '🏁', active: true });
    }

    return steps;
  };

  const compareStatus = (orderStatus, filterValue) => {
    if (filterValue === 'All') return true;
    
    const filterId = parseInt(filterValue);
    const filterLabel = statusMap[filterId];

    if (String(orderStatus) === String(filterValue)) return true;
    if (filterLabel && String(orderStatus).toLowerCase() === String(filterLabel).toLowerCase()) return true;

    if (typeof orderStatus === 'string') {
      const normalizedOrder = orderStatus.toLowerCase().replace(/\s+/g, '');
      const normalizedMap = (filterLabel || '').toLowerCase().replace(/\s+/g, '');
      
      if (normalizedOrder === normalizedMap) return true;

      if (filterId === 0) return ['pending', 'pendingpayment', 'waiting', 'unpaid'].includes(normalizedOrder);
      if (filterId === 1) return ['confirmed', 'approved', 'paid', 'success'].includes(normalizedOrder);
      if (filterId === 8) return ['expired', 'paymentexpired'].includes(normalizedOrder);
      if (filterId === 4) return ['delivered', 'received', 'complete', 'completed'].includes(normalizedOrder);
      if (filterId === 5) return ['cancelled', 'canceled', 'usercancelled'].includes(normalizedOrder);
    }
    
    return false;
  };

  const loadOrderData = async (status = statusFilter) => {
    try {
      setLoading(true);
      const activeGuestToken = guestToken || getGuestToken();
      
      if (!token && !activeGuestToken) {
        setOrderData([]);
        return null;
      }

      let queryParams = 'page=1&pageSize=10';
      if (status !== 'All') queryParams += `&status=${status}`;
      if (startDate) queryParams += `&startDate=${startDate}`;
      if (endDate) queryParams += `&endDate=${endDate}`;

      const headers = {};
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      } else if (activeGuestToken) {
        headers['X-Guest-Token'] = activeGuestToken;
      }

      const res = await fetchWithTokenRefresh(
        `${backendUrl}/api/Order/my?${queryParams}`,
        {
          headers
        },
        refreshToken
      );

      if (!res.ok) {
        if (res.status === 401) {
          if (token) {
            navigate('/login');
          } else {
            setOrderData([]);
          }
          return;
        }
        if (res.status === 404 && !token) {
          setOrderData([]);
          return;
        }
        throw new Error(`Request failed with status ${res.status}`);
      }

      const data = await safeParseJson(res);
      const bodyData = data?.data ?? data?.responseBody?.data ?? [];
      const ordersInResponse = Array.isArray(bodyData)
        ? bodyData
        : (bodyData?.items ?? bodyData?.orders ?? []);

      // 🚀 NO MORE N+1! We use the summary data directly from the list response.
      const mappedOrders = ordersInResponse.map(order => {
        // Backend returns status as descriptive strings now (e.g. "PaymentExpired")
        const rawStatus = order.status;
        const snapshotImage = order.imageurl || order.imageUrl || order.imageURL;
        
        return {
          id: order.id ?? order.orderId,
          orderNumber: order.orderNumber ?? order.number,
          status: rawStatus,
          statusDisplay: order.status || getStatusDisplay(rawStatus),
          total: order.total ?? order.totalAmount ?? order.amount,
          date: order.createdAt ?? order.createdOn ?? order.date,
          image: snapshotImage ? [snapshotImage] : ['/api/placeholder/80/80'],
          name: `Order #${order.orderNumber ?? order.number ?? ''}`,
          price: order.total ?? order.totalAmount ?? order.amount,
          quantity: order.itemCount || 1, // Summary count
          paymentMethod: order.paymentMethod || (String(order.paymentStatus || '').toLowerCase() === 'pending' ? 'Online (Pending)' : 'Online'),
          paymentStatus: order.paymentStatus !== undefined && order.paymentStatus !== null ? String(order.paymentStatus) : 'N/A',
          canBeCancelled: order.canBeCancelled, // Provided by new API
          hasPromo: order.hasPromo ?? Boolean(order.promoCodeSnapshot || order.promoCode),
          promoCodeSnapshot: order.promoCodeSnapshot || order.promoCode,
          promoDiscountPercent: order.promoDiscountPercent,
          promoDiscountAmount: order.promoDiscountAmount,
          subtotalBeforeDiscount: order.subtotalBeforeDiscount
        };
      });

      setOrderData(mappedOrders); // List is already sorted by backend usually
    } catch (error) {
      console.error("Orders load error:", error);
      if (token) {
        toast.error("Failed to load orders");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleTrackOrder = async (orderNumber) => {
    try {
      setModalLoading(true);
      setShowModal(true);
      const endpoint = token ? `/api/Order/number/${orderNumber}` : `/api/Order/guest/number/${orderNumber}`;
      const response = await axios.get(`${backendUrl}${endpoint}`, {
        headers: getAuthHeaders()
      });
      setSelectedOrderDetails(response.data?.responseBody?.data || response.data?.data);
    } catch (error) {
      if (error.response?.status === 401 && token) {
        navigate('/login');
        return;
      }
      toast.error('Failed to load details');
      setShowModal(false);
    } finally {
      setModalLoading(false);
    }
  };

  const handleCancelOrder = async (orderId) => {
    if (!window.confirm('Cancel this order?')) return;
    const reason = window.prompt("Reason:", "Changed my mind");
    if (!reason) return;

    try {
      setLoading(true);
      await axios.put(`${backendUrl}/api/Order/${orderId}/status?status=5`, { reason }, {
        headers: getAuthHeaders()
      });
      toast.success('Order cancelled');
      await loadOrderData();
    } catch (error) {
      if (error.response?.status === 401 && token) {
        navigate('/login');
        return;
      }
      toast.error('Failed to cancel');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const success = params.get('success');
    const pending = params.get('pending');
    const errorMessage = params.get('data.message');
    const orderNumber = params.get('merchant_order_id');

    if (success === 'true') {
      toast.success(`Payment successful! ${orderNumber ? `Order: ${orderNumber}` : ''}`);
      loadOrderData(); // Refresh to show updated status
    } else if (success === 'false' || params.get('error_occured') === 'true') {
      const msg = errorMessage ? decodeURIComponent(errorMessage).replace(/\+/g, ' ') : 'Payment failed or was cancelled';
      toast.error(`${msg} ${orderNumber ? `(${orderNumber})` : ''}`);
    } else if (pending === 'true') {
      toast.info(`Payment is pending review. ${orderNumber ? `Order: ${orderNumber}` : ''}`);
    }

    // Clean up the URL to prevent showing the toast again on refresh
    if (success || pending || errorMessage || params.get('error_occured')) {
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  useEffect(() => {
    loadOrderData();
  }, [token, guestToken, startDate, endDate, statusFilter]);

  useEffect(() => {
    if (orderData.length > 0) {
      let result = [...orderData];
      if (statusFilter !== 'All') {
        result = result.filter(order => compareStatus(order.status, statusFilter));
      }
      if (sortOrder === 'newest') result.sort((a, b) => new Date(b.date) - new Date(a.date));
      else result.sort((a, b) => new Date(a.date) - new Date(b.date));
      setFilteredOrders(result);
    } else setFilteredOrders([]);
  }, [orderData, sortOrder, statusFilter]);

  return (
    <div className='min-h-screen pt-24 pb-20 px-4 sm:px-[5vw] md:px-[7vw] lg:px-[9vw] bg-[var(--bg)] text-[var(--text)]'>
      <div className='mb-12'>
        <Title text1={'MY'} text2={'ORDERS'} />
      </div>

      <div className="bg-[var(--surface)] p-4 sm:p-6 rounded-2xl shadow-sm border border-[var(--border)] mb-8">
        <div className="flex flex-wrap gap-3 sm:gap-4">
          <div className="flex-1 min-w-[140px]">
            <label className="text-[10px] uppercase tracking-widest text-[var(--text-muted)] font-bold mb-1.5 block">Status</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full bg-[var(--surface-raised)] border border-[var(--border)] text-[var(--text)] rounded-xl px-3 py-2.5 text-xs font-semibold focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand)]/30 outline-none transition-all cursor-pointer"
            >
              <option value="All">All Orders</option>
              {Object.entries(statusMap).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </div>
          <div className="flex-1 min-w-[130px]">
            <label className="text-[10px] uppercase tracking-widest text-[var(--text-muted)] font-bold mb-1.5 block">Sort By</label>
            <select
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              className="w-full bg-[var(--surface-raised)] border border-[var(--border)] text-[var(--text)] rounded-xl px-3 py-2.5 text-xs font-semibold focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand)]/30 outline-none transition-all cursor-pointer"
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
            </select>
          </div>
          <div className="flex-1 min-w-[140px]">
            <label className="text-[10px] uppercase tracking-widest text-[var(--text-muted)] font-bold mb-1.5 block">From</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full bg-[var(--surface-raised)] border border-[var(--border)] text-[var(--text)] rounded-xl px-3 py-2.5 text-xs font-semibold focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand)]/30 outline-none transition-all cursor-pointer"
            />
          </div>
          <div className="flex-1 min-w-[140px]">
            <label className="text-[10px] uppercase tracking-widest text-[var(--text-muted)] font-bold mb-1.5 block">To</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full bg-[var(--surface-raised)] border border-[var(--border)] text-[var(--text)] rounded-xl px-3 py-2.5 text-xs font-semibold focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand)]/30 outline-none transition-all cursor-pointer"
            />
          </div>
          {(startDate || endDate) && (
            <div className="flex items-end">
              <button
                onClick={() => { setStartDate(''); setEndDate(''); }}
                className="bg-red-500/10 text-[var(--danger)] border border-red-500/20 rounded-xl px-4 py-2.5 text-xs font-bold hover:bg-red-500/20 transition-all cursor-pointer whitespace-nowrap"
              >
                Clear Dates
              </button>
            </div>
          )}
        </div>
        <div className="mt-3 flex justify-end">
          <span className="text-xs font-bold text-[var(--text)] bg-[var(--surface-raised)] border border-[var(--border)] px-3 py-1.5 rounded-full">
            {filteredOrders.length} {filteredOrders.length === 1 ? 'Order' : 'Orders'}
          </span>
        </div>
      </div>

      <div className="space-y-4">
        {loading ? (
          <div className="py-20 text-center"><div className="animate-spin h-10 w-10 border-b-2 border-[var(--brand)] mx-auto"></div></div>
        ) : filteredOrders.length === 0 ? (
          <div className="py-20 text-center border-2 border-dashed border-[var(--border)] rounded-2xl text-[var(--text-muted)] font-medium">No matches found.</div>
        ) : (
          filteredOrders.map((item, index) => (
            <motion.div
              key={index}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className='bg-[var(--surface)] p-4 sm:p-5 rounded-2xl border border-[var(--border)] shadow-sm hover:shadow-md transition-all group'
            >
              <div className='flex gap-4'>
                {/* Thumbnail */}
                <div className='relative w-20 h-20 sm:w-24 sm:h-24 shrink-0 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-raised)]'>
                  <ProductImage
                    src={item.image[0]}
                    alt={item.name}
                    width={150}
                    height={150}
                    className='w-full h-full object-cover transition-transform group-hover:scale-110 duration-500'
                  />
                </div>

                {/* Info */}
                <div className='flex-1 min-w-0'>
                  <div className="flex flex-wrap items-center gap-1.5 mb-1">
                    <span className="text-[10px] bg-[var(--surface-raised)] border border-[var(--border)] text-[var(--text)] px-2.5 py-0.5 rounded-full font-black tracking-tighter">#{item.orderNumber}</span>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${getStatusColorClass(item.status)}`}>{item.statusDisplay}</span>
                    {(item.hasPromo || item.promoCodeSnapshot) && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full font-black bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 flex items-center gap-1">
                        🏷️ {item.promoCodeSnapshot || "Promo"}
                        {item.promoDiscountPercent ? ` (-${item.promoDiscountPercent}%)` : ""}
                      </span>
                    )}
                  </div>
                  <h3 className='text-sm sm:text-base font-black text-[var(--text)] truncate'>{item.name}</h3>
                  <div className='flex flex-wrap items-center gap-2 sm:gap-4 text-xs font-semibold text-[var(--text-muted)] mt-1'>
                    <p className='text-[var(--accent)] font-black text-sm'>{currency}{item.price}</p>
                    <p>{item.quantity} {item.quantity === 1 ? 'item' : 'items'}</p>
                    <p className='hidden xs:block'>• {new Date(item.date).toLocaleDateString()}</p>
                  </div>
                  <p className='text-[10px] text-[var(--text-muted)] mt-0.5 sm:hidden'>{new Date(item.date).toLocaleDateString()}</p>
                  <div className='flex flex-wrap items-center gap-1.5 mt-1.5'>
                    <span className="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-widest">Pay:</span>
                    <span className="text-[10px] font-black text-[var(--text)]">{item.paymentMethod}</span>
                    <span className={`text-[9px] px-2 py-0.5 rounded-full font-black uppercase ${
                      ['paid', 'success', 'completed', '1'].includes(String(item.paymentStatus).toLowerCase())
                        ? 'bg-emerald-500/15 text-emerald-500'
                        : ['failed', 'expired'].includes(String(item.paymentStatus).toLowerCase())
                        ? 'bg-red-500/15 text-red-500'
                        : 'bg-amber-500/15 text-amber-500'
                    }`}>
                      {item.paymentStatus}
                    </span>
                  </div>
                </div>
              </div>

              {/* Actions row — full width below on mobile */}
              <div className='flex flex-wrap items-center gap-2 mt-3 pt-3 border-t border-[var(--border)]'>
                <button
                  onClick={() => handleTrackOrder(item.orderNumber)}
                  className='flex-1 sm:flex-none bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-white px-5 py-2 rounded-full text-[10px] font-black uppercase tracking-widest shadow transition-colors'
                >
                  Track Order
                </button>
                {isPendingPayment(item.status) && (
                  <button
                    onClick={() => navigate(`/payment/${item.orderNumber}`)}
                    className='flex-1 sm:flex-none text-center text-[10px] font-black border border-[var(--accent)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[#0A1512] px-5 py-2 rounded-full transition-all'
                  >
                    {item.paymentStatus === 'Failed' ? 'Pay Again' : 'Pay Now'}
                  </button>
                )}
                {item.canBeCancelled && (
                  <button
                    onClick={() => handleCancelOrder(item.id)}
                    className='flex-1 sm:flex-none text-center text-[10px] font-black text-[var(--danger)] border border-red-500/30 hover:bg-[var(--danger)] hover:text-white px-5 py-2 rounded-full transition-all'
                  >
                    Cancel
                  </button>
                )}
              </div>
            </motion.div>
          ))
        )}
      </div>

      {/* TRACKING MODAL */}
      <AnimatePresence>
        {showModal && (
          <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setShowModal(false)} className="absolute inset-0 bg-black/80 backdrop-blur-md" />
            <motion.div
              initial={{ opacity: 0, y: 60 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 60 }}
              className="relative bg-[var(--surface)] text-[var(--text)] w-full max-w-4xl max-h-[95vh] sm:max-h-[90vh] overflow-hidden rounded-t-[2rem] sm:rounded-[2rem] shadow-2xl flex flex-col border border-[var(--border)]"
            >
              {modalLoading ? (
                <div className="flex-1 flex flex-col items-center justify-center p-20">
                  <div className="animate-spin h-12 w-12 border-b-2 border-[var(--brand)] mb-4"></div>
                  <p className="font-black tracking-widest uppercase text-xs text-[var(--text-muted)]">Fetching Order Details...</p>
                </div>
              ) : (
                selectedOrderDetails && (
                  <>
                  {/* Header */}
                  <div className="p-5 sm:p-8 border-b border-[var(--border)] flex justify-between items-start gap-3 bg-[var(--surface-raised)]/60">
                    <div className="min-w-0">
                      <h2 className="text-xl sm:text-3xl font-black tracking-tighter truncate text-[var(--text)]">ORDER #{selectedOrderDetails.orderNumber}</h2>
                      <p className="text-[var(--text-muted)] text-[10px] sm:text-xs font-bold uppercase tracking-[0.2em] mt-1">Placed on {new Date(selectedOrderDetails.createdAt).toLocaleDateString()}</p>
                    </div>
                    <button onClick={() => setShowModal(false)} className="shrink-0 h-9 w-9 sm:h-10 sm:w-10 rounded-full bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] shadow-md flex items-center justify-center hover:scale-110 transition-transform">
                      <svg className="w-4 h-4 sm:w-5 sm:h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" /></svg>
                    </button>
                  </div>

                  <div className="flex-1 overflow-y-auto p-4 sm:p-8 space-y-8 custom-scrollbar">
                    {/* Stepper Progress */}
                    <div className="overflow-x-auto pb-2 -mx-4 px-4">
                      <div className="relative flex justify-between items-start min-w-[360px] max-w-3xl mx-auto mb-2">
                        {getStepperSteps(selectedOrderDetails).map((step, i, arr) => (
                          <div key={i} className="flex flex-col items-center relative z-10 flex-1">
                            <div className={`w-10 h-10 sm:w-12 sm:h-12 rounded-2xl flex items-center justify-center text-lg sm:text-xl shadow-lg transition-all duration-500 ${step.error ? 'bg-[var(--danger)] text-white' : step.neutral ? 'bg-[var(--brand)] text-white' : step.active ? 'bg-[var(--brand)] text-white' : 'bg-[var(--surface-raised)] text-[var(--text-muted)] border border-[var(--border)] opacity-50'} ${step.active && !step.error && !step.neutral ? 'scale-110 ring-2 ring-[var(--accent)]' : ''}`}>
                              {step.icon}
                            </div>
                            <span className={`text-[8px] sm:text-[9px] font-black uppercase tracking-tighter mt-2 text-center transition-colors ${step.active ? 'text-[var(--text)]' : 'text-[var(--text-muted)]'}`}>{step.label}</span>
                            {i < arr.length - 1 && (
                              <div className={`absolute top-5 sm:top-6 left-[60%] w-[calc(100%-2rem)] h-1 -z-10 transition-all duration-1000 ${step.active && arr[i + 1].active ? (arr[i+1].error ? 'bg-[var(--danger)]' : 'bg-[var(--brand)]') : 'bg-[var(--border)]'}`} />
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Promo Code Banner if applied */}
                    {(selectedOrderDetails.promoCodeSnapshot || selectedOrderDetails.promoCode || selectedOrderDetails.hasPromo) && (
                      <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span className="text-xl">🏷️</span>
                          <div>
                            <p className="text-[10px] font-black uppercase tracking-widest text-emerald-600 dark:text-emerald-400">Promo Code Applied</p>
                            <p className="text-sm font-black text-[var(--text)] font-mono">
                              {selectedOrderDetails.promoCodeSnapshot || selectedOrderDetails.promoCode}
                              {(selectedOrderDetails.promoDiscountPercent ?? selectedOrderDetails.promoDiscountPercentage) && (
                                <span className="ml-1.5 text-xs text-emerald-500">
                                  (-{selectedOrderDetails.promoDiscountPercent ?? selectedOrderDetails.promoDiscountPercentage}%)
                                </span>
                              )}
                            </p>
                          </div>
                        </div>
                        {(selectedOrderDetails.promoDiscountAmount > 0 || selectedOrderDetails.discountAmount > 0) && (
                          <div className="text-right">
                            <span className="text-[10px] font-bold text-[var(--text-muted)] block">Total Savings</span>
                            <span className="text-sm font-black text-emerald-500">
                              -{currency}{selectedOrderDetails.promoDiscountAmount ?? selectedOrderDetails.discountAmount}
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 sm:gap-8">
                      {/* Left Column: Details */}
                      <div className="lg:col-span-2 space-y-8">
                        {/* Products with Snapshots */}
                        <section>
                          <div className="flex items-center justify-between mb-4">
                            <h3 className="section-title-small text-[var(--text-muted)]">Items In Package</h3>
                            <span className="text-[10px] bg-[var(--surface-raised)] border border-[var(--border)] text-[var(--text)] px-3 py-1 rounded-full font-black uppercase">
                              {selectedOrderDetails.items?.length || 0} {selectedOrderDetails.items?.length === 1 ? 'Item' : 'Items'}
                            </span>
                          </div>
                          <div className="space-y-3">
                            {selectedOrderDetails.items?.map((item, idx) => {
                              const isAvailable = (item.isProductAvailable === undefined || item.isProductAvailable) && 
                                                  (item.isVariantAvailable === undefined || item.isVariantAvailable);
                              const itemImage = item.imageUrl || item.product?.mainImageUrl || '/api/placeholder/150/150';
                              const itemName = item.productName || item.product?.name || "Order Item";
                              const itemColor = item.color || item.product?.productVariantForCartDto?.color;
                              const itemSize = item.size || item.product?.productVariantForCartDto?.size;

                              return (
                                <div key={item.id || idx} className="flex gap-4 p-3.5 rounded-2xl border border-[var(--border)] bg-[var(--surface-raised)]/40 hover:border-[var(--brand)]/30 transition-all">
                                  <div className="relative w-20 h-20 shrink-0 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
                                    <ProductImage
                                      className="w-full h-full object-cover"
                                      src={itemImage}
                                      alt={itemName}
                                      width={150}
                                      height={150}
                                    />
                                  </div>
                                  <div className="flex-1 min-w-0 flex flex-col justify-center">
                                    <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1">
                                      <h4 className="font-black text-sm leading-tight text-[var(--text)] truncate">{itemName}</h4>
                                      {!isAvailable && (
                                        <span 
                                          title="This item is no longer available in the store"
                                          className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-red-500/15 text-red-500 border border-red-500/30 whitespace-nowrap"
                                        >
                                          Item no longer available
                                        </span>
                                      )}
                                    </div>
                                    {(itemSize || itemColor) && (
                                      <p className="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider">
                                        {[itemSize && `Size: ${itemSize}`, itemColor && `Color: ${itemColor}`].filter(Boolean).join(' • ')}
                                      </p>
                                    )}
                                    <div className="flex justify-between items-end mt-2">
                                      <p className="text-xs font-semibold text-[var(--text-muted)]">
                                        {currency}{item.unitPrice} <span className="opacity-60 ml-1">× {item.quantity}</span>
                                      </p>
                                      <p className="text-xs font-black text-[var(--accent)]">{currency}{item.totalPrice}</p>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </section>

                        {/* Latest Payment Information */}
                        <section>
                          <div className="flex items-center justify-between mb-4">
                            <h3 className="section-title-small text-[var(--text-muted)]">Payment Information</h3>
                            <span className="text-[10px] bg-[var(--surface-raised)] border border-[var(--border)] text-[var(--text)] px-3 py-1 rounded-full font-black uppercase">
                              Latest Attempt
                            </span>
                          </div>
                          {(() => {
                            const payments = Array.isArray(selectedOrderDetails.payment)
                              ? selectedOrderDetails.payment
                              : selectedOrderDetails.payment
                              ? [selectedOrderDetails.payment]
                              : [];
                            const latestPay = payments[0] || null;

                            if (!latestPay) {
                              return (
                                <div className="text-center py-6 text-xs font-bold text-[var(--text-muted)] italic bg-[var(--surface-raised)]/20 rounded-2xl border border-[var(--border)]">
                                  No payment records found.
                                </div>
                              );
                            }

                            const isPaid = ['paid', 'success', 'completed'].includes(String(latestPay.status || '').toLowerCase());
                            const isFailed = ['failed', 'expired'].includes(String(latestPay.status || '').toLowerCase());

                            return (
                              <div className="flex items-center gap-4 p-4 rounded-2xl bg-[var(--surface-raised)]/40 border border-[var(--border)] shadow-sm relative overflow-hidden group">
                                <div className={`absolute left-0 top-0 bottom-0 w-1 ${isPaid ? 'bg-emerald-500' : isFailed ? 'bg-red-500' : 'bg-amber-500'}`} />
                                <div className="w-10 h-10 rounded-full bg-[var(--surface)] border border-[var(--border)] flex items-center justify-center text-lg shrink-0">
                                  {latestPay.paymentMethod?.toLowerCase().includes('card') ? '💳' : latestPay.paymentMethod ? '💵' : '🌐'}
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="flex justify-between items-start">
                                    <p className="font-black text-sm uppercase tracking-tighter text-[var(--text)] truncate">{latestPay.paymentMethod || (String(latestPay.status || '').toLowerCase() === 'pending' ? 'Online (Pending)' : 'Online')}</p>
                                    <span className="text-[10px] font-black text-[var(--text-muted)] shrink-0 ml-2">
                                      {latestPay.paymentDate || latestPay.createdAt ? new Date(latestPay.paymentDate || latestPay.createdAt).toLocaleDateString() : ''}
                                    </span>
                                  </div>
                                  <div className="flex justify-between items-center mt-1">
                                    <p className="text-xs font-bold text-[var(--text-muted)] truncate">
                                      {latestPay.providerOrderId ? `Ref: ${latestPay.providerOrderId}` : (latestPay.paymentProvider || 'In-House')}
                                    </p>
                                    <span className={`text-[9px] px-2 py-0.5 rounded-full font-black uppercase ${
                                      isPaid ? 'bg-emerald-500/15 text-emerald-500' : isFailed ? 'bg-red-500/15 text-red-500' : 'bg-amber-500/15 text-amber-500'
                                    }`}>
                                      {latestPay.status || 'Pending'}
                                    </span>
                                  </div>
                                </div>
                                <div className="text-right ml-2 shrink-0">
                                  <p className="text-sm font-black text-[var(--accent)]">{currency}{latestPay.amount ?? selectedOrderDetails.total}</p>
                                </div>
                              </div>
                            );
                          })()}
                        </section>
                      </div>

                      {/* Right Column: Address & Bill */}
                      <div className="space-y-6">
                        <div className="p-6 rounded-3xl bg-[var(--surface-raised)] border border-[var(--border)] text-[var(--text)] shadow-xl">
                          <h3 className="text-xs font-black uppercase tracking-[0.3em] mb-4 text-[var(--text-muted)]">Shipping Details</h3>
                          <p className="font-black text-lg mb-1 text-[var(--text)]">{selectedOrderDetails.customer?.fullName}</p>
                          <p className="text-xs text-[var(--text-muted)] mb-4">{selectedOrderDetails.customer?.email}</p>
                          <div className="space-y-2 text-xs font-medium text-[var(--text-muted)] border-t border-[var(--border)] pt-4">
                            <p className="flex justify-between"><span>Phone:</span> <span className="font-black text-[var(--text)]">{selectedOrderDetails.customer?.phoneNumber}</span></p>
                            <p className="leading-relaxed">
                              <span className="block text-[var(--text-muted)] opacity-70 mb-1">Address:</span> 
                              <span className="text-[var(--text)]">
                                {selectedOrderDetails.customer?.customerAddress?.fullAddress || [
                                  selectedOrderDetails.customer?.customerAddress?.streetAddress,
                                  selectedOrderDetails.customer?.customerAddress?.apartmentSuite,
                                  selectedOrderDetails.customer?.customerAddress?.city,
                                  selectedOrderDetails.customer?.customerAddress?.state,
                                  selectedOrderDetails.customer?.customerAddress?.country,
                                  selectedOrderDetails.customer?.customerAddress?.postalCode && `ZIP: ${selectedOrderDetails.customer.customerAddress.postalCode}`
                                ].filter(Boolean).join(', ') || 'Address not specified'}
                              </span>
                            </p>
                          </div>
                        </div>

                        <div className="p-6 rounded-3xl border border-[var(--border)] bg-[var(--surface-raised)]/40 text-[var(--text)]">
                          <h3 className="text-xs font-black uppercase tracking-[0.3em] mb-4 text-[var(--text-muted)]">Bill Summary</h3>
                          <div className="space-y-3 text-xs">
                            <div className="flex justify-between text-[var(--text-muted)] font-bold"><span>Subtotal (before discount)</span> <span className="text-[var(--text)]">{currency}{selectedOrderDetails.subtotalBeforeDiscount ?? selectedOrderDetails.subtotal}</span></div>
                            {selectedOrderDetails.promoCodeSnapshot && (
                              <>
                                <div className="flex justify-between font-bold">
                                  <span className="flex items-center gap-1.5 text-green-500">
                                    🏷️ {selectedOrderDetails.promoCodeSnapshot}
                                    {selectedOrderDetails.promoDiscountPercent && (
                                      <span className="text-[9px] bg-green-600 text-white rounded-full px-1.5 py-0.5 font-black">
                                        -{selectedOrderDetails.promoDiscountPercent}%
                                      </span>
                                    )}
                                  </span>
                                  <span className="text-green-500">-{currency}{selectedOrderDetails.promoDiscountAmount ?? 0}</span>
                                </div>
                              </>
                            )}
                            <div className="flex justify-between text-[var(--text-muted)] font-bold"><span>Tax</span> <span className="text-[var(--text)]">{currency}{selectedOrderDetails.taxAmount || 0}</span></div>
                            <div className="flex justify-between text-[var(--text-muted)] font-bold"><span>Shipping</span> <span className="text-[var(--text)]">{currency}{selectedOrderDetails.shippingCost || 0}</span></div>
                            {!selectedOrderDetails.promoCodeSnapshot && selectedOrderDetails.discountAmount > 0 && <div className="flex justify-between text-emerald-500 font-black"><span>Discount</span> <span>-{currency}{selectedOrderDetails.discountAmount}</span></div>}
                            <div className="flex justify-between items-center text-lg font-black border-t border-[var(--border)] pt-3 mt-3"><span>TOTAL</span> <span className="text-[var(--accent)]">{currency}{selectedOrderDetails.total}</span></div>
                          </div>
                        </div>

                        {selectedOrderDetails.notes && (
                          <div className="p-4 rounded-2xl border-2 border-dashed border-[var(--border)] text-xs text-[var(--text-muted)] italic bg-[var(--surface-raised)]/20">
                            <p className="font-black uppercase tracking-widest text-[9px] mb-1 not-italic text-[var(--text)]">Admin Notes:</p>
                            {selectedOrderDetails.notes}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="p-4 sm:p-6 border-t border-[var(--border)] flex flex-wrap justify-between items-center gap-3 bg-[var(--surface-raised)]/40">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                      <span className="text-[10px] font-black uppercase tracking-widest text-[var(--text-muted)]">Order is Live</span>
                    </div>
                    <button onClick={() => setShowModal(false)} className="flex-1 sm:flex-none text-center px-8 py-3 bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-white font-black uppercase text-[10px] tracking-widest rounded-full hover:scale-105 active:scale-95 transition-all shadow-xl">Close</button>
                  </div>
                </>
              )
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>

      <style>{`
        .section-title-small { font-size: 10px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.3em; color: var(--text-muted); }
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: var(--border); border-radius: 10px; }
      `}</style>
    </div>
  )
}

export default Orders
