import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Image as ImageIcon, Package, Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import { CURRENCIES, type CatalogProduct, type ShopSettings } from '../types';
import { getSafeHttpsUrl } from '../lib/regions';

interface ProductsViewProps {
  settings: ShopSettings;
  onSaveProducts: (products: CatalogProduct[]) => Promise<void> | void;
  notify: (msg: string) => void;
}

export function ProductsView({ settings, onSaveProducts, notify }: ProductsViewProps) {
  const products = settings.products || [];
  const sym = CURRENCIES[settings.currency]?.symbol || settings.currency;

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [category, setCategory] = useState('');
  const [stock, setStock] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [available, setAvailable] = useState(true);
  const [saving, setSaving] = useState(false);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setPrice('');
    setCategory('');
    setStock('');
    setDescription('');
    setImageUrl('');
    setAvailable(true);
  };

  const startEdit = (p: CatalogProduct) => {
    setEditingId(p.id);
    setName(p.name);
    setPrice(p.price > 0 ? String(p.price) : '');
    setCategory(p.category || '');
    setStock(typeof p.stock === 'number' ? String(p.stock) : '');
    setDescription(p.description || '');
    setImageUrl(p.imageUrl || '');
    setAvailable(p.available);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim().slice(0, 120);
    if (!trimmedName) {
      notify('Please enter a product name.');
      return;
    }
    const rawImg = imageUrl.trim();
    const safeImg = rawImg ? getSafeHttpsUrl(rawImg) : '';
    if (rawImg && !safeImg) {
      notify('Product image link must start with https://');
      return;
    }
    if (!editingId && products.length >= 30) {
      notify('Maximum 30 products allowed in quick catalog.');
      return;
    }

    const parsedStock =
      stock.trim() === '' ? undefined : Math.max(0, Math.min(100000, Math.floor(Number(stock) || 0)));

    const entry: CatalogProduct = {
      id: editingId || `prd_${Date.now().toString(36)}`,
      name: trimmedName,
      price: Math.max(0, Number(price) || 0),
      category: category.trim().slice(0, 60) || undefined,
      stock: parsedStock,
      description: description.trim().slice(0, 200) || undefined,
      imageUrl: safeImg || undefined,
      available,
    };

    const next = editingId
      ? products.map((p) => (p.id === editingId ? entry : p))
      : [entry, ...products];

    setSaving(true);
    try {
      await onSaveProducts(next);
      resetForm();
      notify(editingId ? 'Product updated and synced to your order form.' : 'Product added to your order form.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAvailable = async (id: string) => {
    const next = products.map((p) => (p.id === id ? { ...p, available: !p.available } : p));
    await onSaveProducts(next);
  };

  const handleDelete = async (id: string) => {
    const next = products.filter((p) => p.id !== id);
    await onSaveProducts(next);
    if (editingId === id) resetForm();
    notify('Product removed from catalog.');
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Product Catalog
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Add up to 30 products here. Customers can tap products and pick quantities right on your Order Form link.
        </p>
      </div>

      {/* Add / Edit Form */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {editingId ? 'Edit Product' : 'Add New Product'}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            >
              <X className="w-3.5 h-3.5" />
              <span>Cancel</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="sm:col-span-2 space-y-1">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Product Name *
            </span>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Classic Cotton Hoodie"
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
            />
          </label>

          <label className="space-y-1">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Price ({settings.currency}) *
            </span>
            <input
              type="number"
              min="0"
              step="any"
              required
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="0"
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Category (Optional)
            </span>
            <input
              type="text"
              maxLength={60}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="e.g. Hoodies, Skincare, Shoes"
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
            />
          </label>

          <label className="space-y-1">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Stock Quantity (Leave blank for unlimited)
            </span>
            <input
              type="number"
              min="0"
              max="100000"
              step="1"
              value={stock}
              onChange={(e) => setStock(e.target.value)}
              placeholder="Unlimited (or 0 = Out of Stock)"
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Short Description / Variants (Optional)
            </span>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Sizes S, M, L · Black / Navy"
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
            />
          </label>

          <label className="space-y-1">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Product Image URL (Optional, https://)
            </span>
            <input
              type="url"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              placeholder="https://example.com/product.jpg"
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#0B0F14] border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={available}
              onChange={(e) => setAvailable(e.target.checked)}
              className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
            />
            <span>Available on Order Form</span>
          </label>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white disabled:opacity-60"
          >
            {editingId ? <Save className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{saving ? 'Saving...' : editingId ? 'Save Changes' : 'Add Product'}</span>
          </button>
        </div>
      </form>

      {/* Catalog List */}
      {products.length === 0 ? (
        <div className="bg-white dark:bg-[#111820] border border-slate-200 dark:border-slate-800 rounded-xl px-6 py-12 text-center space-y-2">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 mx-auto flex items-center justify-center">
            <Package className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            No products added yet
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
            Add your best-selling items above so customers can select them directly on your public order form link.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {products.map((p) => {
            const safeImg = getSafeHttpsUrl(p.imageUrl);
            return (
              <div
                key={p.id}
                className={`bg-white dark:bg-[#111820] border rounded-xl p-4 flex items-center gap-3 ${
                  p.available
                    ? 'border-slate-200 dark:border-slate-800'
                    : 'border-slate-200/70 dark:border-slate-800/70 opacity-65'
                }`}
              >
                {safeImg ? (
                  <img
                    src={safeImg}
                    alt={p.name}
                    className="w-14 h-14 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-slate-50 dark:bg-slate-900"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center shrink-0">
                    <ImageIcon className="w-5 h-5" />
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {p.name}
                    </h3>
                    {!p.available && (
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
                        Hidden
                      </span>
                    )}
                    {typeof p.stock === 'number' && p.stock === 0 && (
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-400">
                        Out of Stock
                      </span>
                    )}
                    {typeof p.stock === 'number' && p.stock > 0 && (
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 font-mono">
                        {p.stock} left
                      </span>
                    )}
                  </div>
                  {(p.category || p.description) && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {p.category ? `${p.category}` : ''}
                      {p.category && p.description ? ' · ' : ''}
                      {p.description || ''}
                    </p>
                  )}
                  <p className="text-xs font-mono font-semibold text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
                    {sym} {p.price.toLocaleString()}
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleToggleAvailable(p.id)}
                    title={p.available ? 'Hide from form' : 'Show on form'}
                    aria-label={p.available ? 'Hide product' : 'Show product'}
                    className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {p.available ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => startEdit(p)}
                    title="Edit product"
                    aria-label="Edit product"
                    className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(p.id)}
                    title="Delete product"
                    aria-label="Delete product"
                    className="p-1.5 rounded-md text-slate-400 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
