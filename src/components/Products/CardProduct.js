import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import { useDispatch, useSelector } from 'react-redux';
import uniqid from 'uniqid';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  Coffee,
  CupSoda,
  Flame,
  Info,
  IceCreamCone,
  Minus,
  Plus,
  Snowflake,
  Sparkles,
  X,
} from 'lucide-react';

import { addToCart, decrementById, removeFromCart, setProductFlavorBreakdown } from '../../redux/cart/cartSlice';
import {
  Background,
  BodyScroll,
  BotonAgregar,
  BotonCompraLocal,
  CardProductStyled,
  ContentAclaracion,
  Field,
  FooterSticky,
  GhostPill,
  Header,
  InputDetalle,
  LabelRow,
  OptionBtn,
  OptionsGrid,
  RemoveLink,
  selectCompact,
  SelectStyles,
  Subtitle,
  Title,
  WindowProductStyled,
} from './styles/CardProductStyled';

import {
  ACCENTS,
  dubai,
  clasica,
  tortas,
  gio,
  alfajores,
  smoothies,
  cookies,
  cookiesRellenas,
  PRODUCT_OPTIONS,
  KNOWN_SPECIFIC_FLAVORS,
  GENERIC_PRODUCT_OPTION_MATCHERS,
  hasSpecificFlavorInName,
  getMatchedProductOptionKey,
} from './productOptionsConstants';
import { isExtraInStock, isCupInStock, isDrinkCold } from '../../utils/cafeStockSync';
import { getCleanSizeLabel } from '../Orders/baristaRecipesData';
import ProductInfoIcon from './ProductInfoIcon';
import { isProductOptionFlagAvailable } from '../../utils/productStock';

const isElectron = !!window.electron;

const formatCupName = (value = '') => {
  const name = value.replace(/^\s+/, '');
  return name ? name.charAt(0).toLocaleUpperCase('es-AR') + name.slice(1) : '';
};

const formatCupNameForOrder = (value = '') => {
  const name = formatCupName(value).trim();
  return name ? `${name} :)` : '';
};

export default function CardProduct({
  name,
  price,
  id,
  category,
  // Props recibidas desde el padre (Products.js)
  flatOptions = [],
  groupOptions = [],
  loadingSabores = false,
  isCafeteria = false,
  cafeteriaExtras = [],
  price_8oz = 0,
  price_12oz = 0,
  price_16oz = 0,
  leche_almendras = false,
  extra_shot = false,
  crema = false,
  name_vaso = false,
  permite_frio = undefined,
  opcion_frio = undefined,
  allow_cold = undefined,
  permite_canela = undefined,
  opcion_canela = undefined,
  allow_cinnamon = undefined,
  canela_opcion = undefined,
  canela = undefined,
  options = null,
  opciones = null,
  sabores = null,
  variedades = null,
  variedad = null,
  description = '',
  descripcion = '',
  recipe8oz = '',
  recipe12oz = '',
  recipe16oz = '',
  recipes = null,
  stock = null,
  onUpdateStock = null,
  ...restProps
}) {
  const dispatch = useDispatch();
  const cupSizesStock = useSelector((s) => s.actions?.cupSizesStock || {});
  const extrasStock = useSelector((s) => s.actions?.extrasStock || {});


  const normalizedName = (name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  const cleanNoSpaces = normalizedName.replace(/\s+/g, '');
  const isMilkshake =
    cleanNoSpaces.includes('milkshake') ||
    normalizedName.includes('milk shake') ||
    normalizedName.includes('shake') ||
    normalizedName.includes('batido');
  const isSmoothie =
    cleanNoSpaces.includes('smoothie') ||
    normalizedName.includes('smoothie') ||
    category?.toLowerCase() === 'smoothie';
  const isFrappe =
    cleanNoSpaces.includes('frappe') ||
    normalizedName.includes('frappe') ||
    category?.toLowerCase() === 'frappe' ||
    (category?.toLowerCase() === 'frio' &&
      (normalizedName.includes('oreo') ||
        normalizedName.includes('pistacho') ||
        normalizedName.includes('dulce de leche') ||
        normalizedName.includes('mocca')));

  // --- Opciones/Sabores directos desde el campo JSON del producto en PocketBase ---
  const rawProductOptions =
    options ??
    opciones ??
    variedades ??
    variedad ??
    restProps?.options ??
    restProps?.opciones ??
    (category !== 'Helado' ? sabores ?? restProps?.sabores : null);

  const parsedDirectOptions = useMemo(() => {
    if (!rawProductOptions) return [];
    let raw = rawProductOptions;
    if (typeof raw === 'string') {
      try {
        raw = JSON.parse(raw);
      } catch {
        if (raw.includes('\n')) {
          return raw
            .split('\n')
            .map((s) => s.replace(/^[-*•\d.]+\s*/, '').trim())
            .filter(Boolean)
            .map((s) => ({ value: s, label: s }));
        }
        if (raw.includes(',')) {
          return raw
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
            .map((s) => ({ value: s, label: s }));
        }
        if (raw.includes(';')) {
          return raw
            .split(';')
            .map((s) => s.trim())
            .filter(Boolean)
            .map((s) => ({ value: s, label: s }));
        }
        if (raw.trim()) {
          return [{ value: raw.trim(), label: raw.trim() }];
        }
        return [];
      }
    }
    if (Array.isArray(raw)) {
      return raw
        .map((item) => {
          if (!item) return null;
          if (typeof item === 'string') return { value: item.trim(), label: item.trim() };
          if (typeof item === 'object') {
            const val =
              item.value ??
              item.label ??
              item.name ??
              item.nombre ??
              item.sabor ??
              item.variedad ??
              item.title ??
              '';
            return val ? { value: String(val).trim(), label: String(val).trim() } : null;
          }
          return { value: String(item).trim(), label: String(item).trim() };
        })
        .filter(Boolean);
    }
    if (typeof raw === 'object' && raw !== null) {
      const list = Array.isArray(raw.options)
        ? raw.options
        : Array.isArray(raw.sabores)
          ? raw.sabores
          : Array.isArray(raw.opciones)
            ? raw.opciones
            : Array.isArray(raw.variedades)
              ? raw.variedades
              : Array.isArray(raw.items)
                ? raw.items
                : Object.values(raw);
      if (Array.isArray(list)) {
        return list
          .map((item) => {
            if (!item) return null;
            if (typeof item === 'string') return { value: item.trim(), label: item.trim() };
            if (typeof item === 'object') {
              const val =
                item.value ??
                item.label ??
                item.name ??
                item.nombre ??
                item.sabor ??
                item.variedad ??
                item.title ??
                '';
              return val ? { value: String(val).trim(), label: String(val).trim() } : null;
            }
            return { value: String(item).trim(), label: String(item).trim() };
          })
          .filter(Boolean);
      }
    }
    return [];
  }, [rawProductOptions]);

  const isPasteleriaCategory =
    category?.toLowerCase() === 'pasteleria' ||
    category?.toLowerCase() === 'pastelería';

  const isPasteleriaName =
    normalizedName.includes('cookie') ||
    normalizedName.includes('torta') ||
    normalizedName.includes('alfajor') ||
    normalizedName.includes('muffin') ||
    normalizedName.includes('budin') ||
    normalizedName.includes('croissant') ||
    normalizedName.includes('medialuna') ||
    normalizedName.includes('pote gio');

  const isPasteleriaOrFood = isPasteleriaCategory || isPasteleriaName;

  // --- Opciones unificadas para productos de Cafetería ---
  const cafeteriaProductOptions = useMemo(() => {
    // 1. Opciones directas desde PocketBase (campo JSON options / opciones)
    if (parsedDirectOptions.length > 0) {
      return parsedDirectOptions;
    }

    // Bebidas en general (chocolate caliente, cafés, té, milkshake, etc.) NO deben mostrar sabores de helado
    if ((!isPasteleriaOrFood && !isSmoothie) || isMilkshake) {
      return [];
    }

    // Si el nombre ya contiene un sabor específico (ej: "Cookie Kinder", "Cookie Marroc"), NO usar opciones genéricas
    if (hasSpecificFlavorInName(normalizedName)) {
      return [];
    }

    // 3. Fallback desde PRODUCT_OPTIONS estático (solo para productos genéricos: "cookie", "cookie rellena", etc.)
    const matchedKey = getMatchedProductOptionKey(normalizedName);

    if (matchedKey && PRODUCT_OPTIONS[matchedKey]?.length > 0) {
      return PRODUCT_OPTIONS[matchedKey].map((opt) => ({ value: opt, label: opt }));
    }

    // 4. Buscar coincidencia en la colección sabores de PB solo si el producto es genérico
    if (groupOptions.length > 0) {
      const match = groupOptions.find((g) => {
        const groupLabel = (g.label || '')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .trim();
        const groupLabelClean = groupLabel.replace(/\s+/g, '');
        return (
          (groupLabelClean.includes('cookie') ||
            groupLabelClean.includes('torta') ||
            groupLabelClean.includes('alfajor') ||
            groupLabelClean.includes('pasteleria')) &&
          (normalizedName === groupLabel ||
            cleanNoSpaces === groupLabelClean ||
            (matchedKey && groupLabelClean === matchedKey.replace(/\s+/g, '')))
        );
      });
      if (match && match.options?.length > 0) {
        return match.options;
      }
    }

    return [];
  }, [
    parsedDirectOptions,
    isMilkshake,
    isSmoothie,
    isPasteleriaOrFood,
    groupOptions,
    normalizedName,
    cleanNoSpaces,
  ]);

  // Opciones de sabores de helado para milkshake y productos con helado
  const iceCreamFlavorOptions = useMemo(() => {
    const list = groupOptions.length > 0 ? groupOptions : flatOptions;
    if (Array.isArray(list)) {
      return list.map((item) => {
        if (item && Array.isArray(item.options)) {
          return {
            ...item,
            options: [...item.options].sort((a, b) =>
              (a.label || a.value || '').localeCompare(b.label || b.value || '', 'es', {
                sensitivity: 'base',
              })
            ),
          };
        }
        return item;
      });
    }
    return [];
  }, [groupOptions, flatOptions]);

  // --- Estados de selección ---
  const [open, setOpen] = useState(false);
  const [stockPanelOpen, setStockPanelOpen] = useState(false);
  const [selectedTemperature, setSelectedTemperature] = useState('');
  const [selectedSize, setSelectedSize] = useState('');
  const [selectedExtraIds, setSelectedExtraIds] = useState([]);
  const [isExtrasExpanded, setIsExtrasExpanded] = useState(false);
  const [selectedVariety, setSelectedVariety] = useState('');
  const [selectedFlavor, setSelectedFlavor] = useState(null);
  const [withCinnamon, setWithCinnamon] = useState(false);
  const [cinnamonChoiceMade, setCinnamonChoiceMade] = useState(false);
  const [withCoffee, setWithCoffee] = useState(true);
  const [vasoName, setVasoName] = useState('');
  const [requiresCupName, setRequiresCupName] = useState(true);
  const [hasNote, setHasNote] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [isHoveredSubmit, setIsHoveredSubmit] = useState(false);
  const [showFlavorShortcutInfo, setShowFlavorShortcutInfo] = useState(false);
  const [isFlavorShortcutInfoHovered, setIsFlavorShortcutInfoHovered] = useState(false);
  const { cartItems } = useSelector((state) => state.cart);
  const [flavorCounts, setFlavorCounts] = useState({});
  // En el POS el catálogo siempre se puede vender: el estado de stock se usa
  // únicamente para administrarlo, no para bloquear productos o variantes.
  const productAvailable = true;
  const isOptionAvailable = () => true;

  const renderStockPanel = () => stockPanelOpen && createPortal(
    <>
      <div
        onClick={() => setStockPanelOpen(false)}
        style={{ position: 'fixed', inset: 0, zIndex: 12000, background: 'rgba(15, 23, 42, .48)', backdropFilter: 'blur(3px)' }}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Stock de ${name}`}
        style={{
          position: 'fixed',
          zIndex: 12001,
          left: '50%',
          top: '50%',
          transform: 'translate(-50%, -50%)',
          width: 'min(390px, calc(100vw - 32px))',
          maxHeight: 'min(620px, calc(100vh - 40px))',
          overflowY: 'auto',
          borderRadius: 18,
          padding: 18,
          background: '#fff',
          boxShadow: '0 24px 70px rgba(15, 23, 42, .28)',
          fontFamily: 'Inter, sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 14 }}>
          <div>
            <div style={{ fontSize: 12, color: '#64748b', fontWeight: 700 }}>Disponibilidad</div>
            <div style={{ fontSize: 18, color: '#1e293b', fontWeight: 850 }}>{name}</div>
          </div>
          <button type="button" onClick={() => setStockPanelOpen(false)} style={{ border: 0, background: '#f1f5f9', width: 32, height: 32, borderRadius: 9, cursor: 'pointer' }}>
            <X size={16} />
          </button>
        </div>

        <button
          type="button"
          onClick={() => onUpdateStock?.('')}
          style={{
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            border: `1px solid ${productAvailable ? '#bbf7d0' : '#fecaca'}`,
            borderRadius: 12,
            padding: '11px 12px',
            background: productAvailable ? '#f0fdf4' : '#fef2f2',
            color: productAvailable ? '#166534' : '#b91c1c',
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          <span>Producto completo</span>
          <span>{productAvailable ? 'Disponible' : 'Agotado'}</span>
        </button>

        {parsedDirectOptions.length > 0 && (
          <div style={{ marginTop: 14, display: 'grid', gap: 8 }}>
            <div style={{ fontSize: 11, color: '#64748b', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.05em' }}>Opciones</div>
            {parsedDirectOptions.map((option) => {
              const available = isProductOptionFlagAvailable(stock, option.value);
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => onUpdateStock?.(option.value)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    border: '1px solid #e2e8f0',
                    borderRadius: 11,
                    padding: '9px 11px',
                    background: '#fff',
                    color: '#334155',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ textAlign: 'left' }}>{option.label}</span>
                  <span style={{ color: available ? '#15803d' : '#b91c1c', fontSize: 11 }}>
                    {available ? 'Disponible' : 'Agotado'}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </>,
    document.body
  );

  const handleFlavorClick = (label) => {
    const nextCounts = {
      ...flavorCounts,
      [label]: (flavorCounts[label] || 0) + 1,
    };
    setFlavorCounts(nextCounts);

    const totalQty = Object.values(nextCounts).reduce((acc, c) => acc + c, 0);
    const activeFlavors = Object.entries(nextCounts).filter(([_, c]) => c > 0);
    const saboresArray =
      activeFlavors.length === 1
        ? [activeFlavors[0][0]]
        : activeFlavors.map(([lbl, c]) => (c > 1 ? `${c}x ${lbl}` : lbl));

    const finalNote = hasNote && noteText.trim() ? noteText.trim() : '';
    const finalBreakdownName = isFrappe && !/frapp[eé]/i.test(name) ? `Frappe ${name}` : name;

    dispatch(
      setProductFlavorBreakdown({
        id: id,
        name: finalBreakdownName,
        price: basePrice || price || 0,
        category: category || 'Cafetería',
        isCafeteria: Boolean(
          isCafeteria ||
          category === 'clasico' ||
          category === 'frio' ||
          category === 'cold' ||
          category === 'frappe' ||
          category === 'smoothie' ||
          category === 'pasteleria' ||
          category === 'Cafetería' ||
          category === 'cafeteria'
        ),
        quantity: totalQty,
        sabores: saboresArray,
        saboresBreakdown: nextCounts,
        ...(finalNote ? { note: finalNote, listdetalle: finalNote } : {}),
      })
    );
  };

  const handleFlavorDecrement = (e, label) => {
    e.stopPropagation();
    const current = flavorCounts[label] || 0;
    const nextCounts = { ...flavorCounts };
    if (current <= 1) {
      delete nextCounts[label];
    } else {
      nextCounts[label] = current - 1;
    }
    setFlavorCounts(nextCounts);

    const totalQty = Object.values(nextCounts).reduce((acc, c) => acc + c, 0);
    const activeFlavors = Object.entries(nextCounts).filter(([_, c]) => c > 0);
    const saboresArray =
      activeFlavors.length === 1
        ? [activeFlavors[0][0]]
        : activeFlavors.map(([lbl, c]) => (c > 1 ? `${c}x ${lbl}` : lbl));

    const finalNote = hasNote && noteText.trim() ? noteText.trim() : '';
    const finalDecName = isFrappe && !/frapp[eé]/i.test(name) ? `Frappe ${name}` : name;

    dispatch(
      setProductFlavorBreakdown({
        id: id,
        name: finalDecName,
        price: basePrice || price || 0,
        category: category || 'Cafetería',
        isCafeteria: Boolean(
          isCafeteria ||
          category === 'clasico' ||
          category === 'frio' ||
          category === 'cold' ||
          category === 'frappe' ||
          category === 'smoothie' ||
          category === 'pasteleria' ||
          category === 'Cafetería' ||
          category === 'cafeteria'
        ),
        quantity: totalQty,
        sabores: saboresArray,
        saboresBreakdown: nextCounts,
        ...(finalNote ? { note: finalNote, listdetalle: finalNote } : {}),
      })
    );
  };

  const totalAddedInModal = useMemo(() => {
    return Object.values(flavorCounts).reduce((acc, count) => acc + count, 0);
  }, [flavorCounts]);

  const isCappuccino = useMemo(() => {
    return normalizedName.includes('cappuccino') || normalizedName.includes('capuchino');
  }, [normalizedName]);

  // Detección de bebidas que admiten canela (Cappuccino, Latte, Mocca, etc. o configurado en PocketBase)
  const supportsCinnamonOption = useMemo(() => {
    // La canela se ofrece únicamente en cappuccino, incluso si la configuración
    // general del producto llegara a habilitarla en otras bebidas.
    if (!isCappuccino) return false;

    const explicitCinnamon =
      permite_canela ??
      opcion_canela ??
      allow_cinnamon ??
      canela_opcion ??
      canela ??
      restProps?.permite_canela ??
      restProps?.opcion_canela ??
      restProps?.allow_cinnamon ??
      restProps?.canela_opcion ??
      restProps?.canela;

    if (explicitCinnamon === false) return false;
    if (explicitCinnamon === true) return true;

    if (
      isPasteleriaOrFood ||
      category === 'extra' ||
      category === 'Pastelería' ||
      category === 'pasteleria' ||
      category === 'Helado' ||
      category === 'Paletas'
    ) {
      return false;
    }

    const isCinnamonEligible =
      normalizedName.includes('cappuccino') ||
      normalizedName.includes('capuchino') ||
      normalizedName.includes('latte') ||
      normalizedName.includes('flat white') ||
      normalizedName.includes('mocca') ||
      normalizedName.includes('mocha') ||
      normalizedName.includes('macchiato') ||
      normalizedName.includes('chocolate caliente') ||
      normalizedName.includes('submarino');

    return Boolean(isCinnamonEligible);
  }, [
    permite_canela,
    opcion_canela,
    allow_cinnamon,
    canela_opcion,
    canela,
    restProps,
    isCappuccino,
    isPasteleriaOrFood,
    category,
    normalizedName,
  ]);

  // Detección de bebidas que permiten quitar el café (Frappés que llevan café por defecto, o configurado en PocketBase)
  const supportsSinCafeOption = useMemo(() => {
    const explicit =
      restProps?.permite_sin_cafe ??
      restProps?.opcion_sin_cafe ??
      restProps?.allow_decaf ??
      restProps?.sin_cafe;

    if (explicit === false) return false;
    if (explicit === true) return true;

    // Frappés estándar con café (excluyendo batidos y smoothies)
    if (isFrappe && !isSmoothie && !isMilkshake) {
      return true;
    }

    return false;
  }, [restProps, isFrappe, isSmoothie, isMilkshake]);

  // Detección de bebidas que llevan leche por naturaleza o receta
  const isMilkDrink = useMemo(() => {
    // Si PocketBase lo habilita explícitamente en el producto
    if (leche_almendras || restProps?.leche_almendras || restProps?.permite_leche_almendras) {
      return true;
    }

    // Exclusiones directas (comida, pastelería, helados, smoothies, extras)
    if (
      isPasteleriaOrFood ||
      isSmoothie ||
      category === 'extra' ||
      category === 'Helado' ||
      category === 'Paletas'
    ) {
      return false;
    }

    // Bebidas que explícitamente no llevan leche
    if (
      normalizedName.includes('americano') ||
      normalizedName.includes('espresso') ||
      normalizedName.includes('ristretto') ||
      normalizedName.includes('infusion') ||
      normalizedName.includes('té') ||
      normalizedName.includes('te ') ||
      normalizedName === 'te'
    ) {
      return false;
    }

    // 1. Frappés y batidos / milkshakes (todos llevan leche en su preparación)
    if (isFrappe || isMilkshake || category === 'frappe') {
      return true;
    }

    // 2. Cafetería caliente y fría que contiene leche por receta
    const milkKeywords = [
      'latte',
      'flat white',
      'cappuccino',
      'capuchino',
      'mocca',
      'mocha',
      'macchiato',
      'cortado',
      'lagrima',
      'con leche',
      'chocolate caliente',
      'chocolate',
      'submarino',
    ];

    if (milkKeywords.some((kw) => normalizedName.includes(kw))) {
      return true;
    }

    // 3. Revisar si la receta o descripción en PocketBase menciona leche
    const allRecipeTexts = [
      recipe8oz,
      recipe12oz,
      recipe16oz,
      description,
      descripcion,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    if (allRecipeTexts.length > 0) {
      const cleanRecipe = allRecipeTexts.replace(/dulce\s+de\s+leche/g, '');
      if (cleanRecipe.includes('leche')) {
        return true;
      }
    }

    return false;
  }, [
    leche_almendras,
    restProps,
    isPasteleriaOrFood,
    isSmoothie,
    category,
    normalizedName,
    isFrappe,
    isMilkshake,
    recipe8oz,
    recipe12oz,
    recipe16oz,
    description,
    descripcion,
  ]);

  // Filtrar los extras disponibles según los booleanos configurados en el producto (PocketBase)
  const isExtraAllowed = useCallback(
    (extra) => {
      const norm = (extra?.name || extra?.title || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();

      // Leche de Almendras (disponible si PB lo activa o si es cualquier bebida con leche)
      if (norm.includes('almendra')) {
        return Boolean(leche_almendras || isMilkDrink);
      }
      // Extra Shot
      if (norm.includes('shot')) {
        return Boolean(extra_shot);
      }
      // Crema
      if (norm.includes('crema')) {
        return Boolean(crema);
      }
      // Canela solo se gestiona con el selector propio del cappuccino.
      if (norm.includes('canela')) {
        return false;
      }

      return true;
    },
    [leche_almendras, isMilkDrink, extra_shot, crema]
  );

  const allowedCafeteriaExtras = useMemo(() => {
    const list = cafeteriaExtras
      .filter(isExtraAllowed)
      .map((extra) => {
        const norm = (extra?.name || extra?.title || '')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .trim();
        // Si es canela en otra bebida, asegurar que sea sin costo (price_extra: 0)
        if (norm.includes('canela')) {
          return {
            ...extra,
            price_extra: 0,
            inStock: isExtraInStock(extra, extrasStock),
          };
        }
        return {
          ...extra,
          inStock: isExtraInStock(extra, extrasStock),
        };
      });

    // Si es una bebida con leche y no vino el extra "Leche de Almendras" desde PB, asegurar fallback
    if (isMilkDrink) {
      const hasAlmendrasAlready = list.some((e) => {
        const norm = (e?.name || e?.title || '')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        return norm.includes('almendra');
      });

      if (!hasAlmendrasAlready) {
        list.push({
          id: 'extra-leche-almendras-fallback',
          name: 'Leche Almendras',
          price_extra: 0,
          inStock: isExtraInStock({ name: 'leche almendras' }, extrasStock),
        });
      }
    }

    // Ordenar para que Leche de Almendras quede al principio si es bebida con leche
    if (isMilkDrink) {
      list.sort((a, b) => {
        const aNorm = (a?.name || '').toLowerCase();
        const bNorm = (b?.name || '').toLowerCase();
        if (aNorm.includes('almendra')) return -1;
        if (bNorm.includes('almendra')) return 1;
        return 0;
      });
    }

    return list;
  }, [
    cafeteriaExtras,
    isExtraAllowed,
    extrasStock,
    isMilkDrink,
    isCappuccino,
    isPasteleriaOrFood,
    category,
  ]);

  const isInherentlyCold = useMemo(() => {
    const catNorm = (category || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const nameNorm = (name || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    return (
      catNorm.includes('frappe') ||
      catNorm.includes('frio') ||
      catNorm.includes('cold') ||
      nameNorm.includes('frappe') ||
      nameNorm.includes('smoothie') ||
      nameNorm.includes('milkshake') ||
      nameNorm.includes('shake') ||
      nameNorm.includes('batido')
    );
  }, [category, name]);

  // Detectar si el producto pertenece a cafetería (por prop, categoría o atributos de café)
  const isCafeItem = Boolean(
    isMilkshake ||
    isSmoothie ||
    isCafeteria ||
    category === 'clasico' ||
    category === 'frappe' ||
    category === 'frio' ||
    category === 'smoothie' ||
    category === 'pasteleria' ||
    category === 'extra' ||
    category === 'Cafetería' ||
    category === 'cafeteria' ||
    Number(price_8oz) > 0 ||
    Number(price_12oz) > 0 ||
    Number(price_16oz) > 0 ||
    normalizedName.includes('latte') ||
    normalizedName.includes('mocca') ||
    normalizedName.includes('cappuccino') ||
    normalizedName.includes('americano') ||
    normalizedName.includes('macchiato') ||
    normalizedName.includes('espresso') ||
    normalizedName.includes('flat white')
  );

  const isCafeteriaProduct = Boolean(isCafeteria || isCafeItem);

  const productInfoData = useMemo(
    () => ({
      name,
      category,
      isCafeteria: isCafeteriaProduct,
      description: description || restProps.description || '',
      descripcion: descripcion || restProps.descripcion || '',
      recipes: recipes || restProps.recipes || null,
      recipe8oz: recipe8oz || restProps.recipe8oz || '',
      recipe12oz: recipe12oz || restProps.recipe12oz || '',
      recipe16oz: recipe16oz || restProps.recipe16oz || '',
    }),
    [name, category, isCafeteriaProduct, description, descripcion, recipes, recipe8oz, recipe12oz, recipe16oz, restProps]
  );

  // Solo las bebidas con doble versión reciben este selector. PocketBase puede
  // habilitarlo explícitamente; si no, usamos una lista conservadora para no
  // ofrecer frío en bebidas que son solo calientes.
  const supportsTemperatureOption = useMemo(() => {
    // 1. Si explícitamente se configuró en PocketBase que NO permite frío:
    const explicitColdConfig =
      permite_frio ??
      opcion_frio ??
      allow_cold ??
      restProps?.permite_frio ??
      restProps?.opcion_frio ??
      restProps?.allow_cold;
    const explicitColdValue =
      typeof explicitColdConfig === 'string'
        ? explicitColdConfig.trim().toLowerCase()
        : explicitColdConfig;

    if (explicitColdValue === false || explicitColdValue === 'false') return false;

    // 2. Si ya es intrínsecamente fría (frappé, milkshake, smoothie), pastelería o extra:
    if (isInherentlyCold || isPasteleriaOrFood || category === 'extra') return false;

    // 3. Si explícitamente se configuró que SÍ permite frío:
    if (explicitColdValue === true || explicitColdValue === 'true') return true;

    // 4. Bebidas que por su naturaleza tradicional son exclusivamente calientes:
    const isHotOnlyDrink =
      normalizedName === 'espresso' ||
      normalizedName.startsWith('espresso ') ||
      normalizedName === 'flat white' ||
      normalizedName === 'cortado' ||
      normalizedName.startsWith('cortado ') ||
      normalizedName.includes('chocolate caliente');

    if (isHotOnlyDrink) return false;

    // 5. Valores por defecto: solo recetas que existen naturalmente en ambas versiones.
    const isDualTemperatureCoffee =
      normalizedName.includes('latte') ||
      normalizedName.includes('mocca') ||
      normalizedName.includes('mocha') ||
      normalizedName.includes('americano') ||
      normalizedName.includes('macchiato');

    return Boolean(isCafeteria && isDualTemperatureCoffee);
  }, [
    permite_frio,
    opcion_frio,
    allow_cold,
    restProps,
    isInherentlyCold,
    isPasteleriaOrFood,
    isCafeteria,
    normalizedName,
  ]);

  const isColdDrink = useMemo(() => {
    if (isInherentlyCold) return true;
    if (supportsTemperatureOption) {
      return selectedTemperature === 'Frío';
    }
    return isDrinkCold({ category, name });
  }, [isInherentlyCold, supportsTemperatureOption, selectedTemperature, category, name]);

  const temperatureBadge = useMemo(() => {
    // Solo bebidas: los alimentos, extras y pastelería no necesitan indicador.
    if (!isCafeteriaProduct || isPasteleriaOrFood || category === 'extra') return null;
    const both = supportsTemperatureOption;
    const coldOnly = !both && (isInherentlyCold || isDrinkCold({ category, name }));
    const iconStyle = { flexShrink: 0, display: 'block' };
    return (
      <span
        title={both ? 'Disponible caliente y fría' : coldOnly ? 'Bebida fría' : 'Bebida caliente'}
        aria-label={both ? 'Caliente y fría' : coldOnly ? 'Fría' : 'Caliente'}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 2, flexShrink: 0 }}
      >
        {both ? <Flame size={14} strokeWidth={2.5} color="#b91c1c" style={iconStyle} /> : null}
        {both || coldOnly ? <Snowflake size={14} strokeWidth={2.5} color="#0284c7" style={iconStyle} /> : null}
        {!both && !coldOnly ? <Flame size={14} strokeWidth={2.5} color="#b91c1c" style={iconStyle} /> : null}
      </span>
    );
  }, [isCafeteriaProduct, isPasteleriaOrFood, category, supportsTemperatureOption, isInherentlyCold, name]);

  const handleTemperatureChange = (temp) => {
    setSelectedTemperature(temp);
    // El tamaño depende de la temperatura (8oz no está disponible en frío).
    // Al cambiarla se vuelve a elegir para mantener el flujo por pasos.
    setSelectedSize('');
  };

  const modalTemperature = useMemo(() => {
    if (!isCafeteriaProduct || isPasteleriaOrFood || category === 'extra') return null;
    if (supportsTemperatureOption) return selectedTemperature || null;

    return isInherentlyCold || isDrinkCold({ category, name }) ? 'Frío' : 'Caliente';
  }, [
    isCafeteriaProduct,
    isPasteleriaOrFood,
    category,
    supportsTemperatureOption,
    selectedTemperature,
    isInherentlyCold,
    name,
  ]);

  const modalTitle = useMemo(() => {
    const baseName = isFrappe && !/frapp[eé]/i.test(name) ? `Frappe ${name}` : String(name || '');

    if (supportsTemperatureOption && selectedTemperature === 'Frío') {
      return /^iced\s+/i.test(baseName) ? baseName : `Iced ${baseName}`;
    }

    return baseName;
  }, [isFrappe, name, supportsTemperatureOption, selectedTemperature]);

  const allConfiguredSizes = useMemo(() => {
    const list = [];
    const p8 = Number(price_8oz);
    const p12 = Number(price_12oz);
    const p16 = Number(price_16oz);

    if (!isNaN(p8) && p8 > 0) {
      list.push({
        size: '8oz',
        label: 'Mini (8oz)',
        name: 'Mini',
        oz: '8 oz',
        price: p8,
        inStock: isCupInStock('8oz', isColdDrink, cupSizesStock),
      });
    }
    if (!isNaN(p12) && p12 > 0) {
      list.push({
        size: '12oz',
        label: 'Plus (12oz)',
        name: 'Plus',
        oz: '12 oz',
        price: p12,
        inStock: isCupInStock('12oz', isColdDrink, cupSizesStock),
      });
    }
    if (!isNaN(p16) && p16 > 0) {
      list.push({
        size: '16oz',
        label: 'Ultra (16oz)',
        name: 'Ultra',
        oz: '16 oz',
        price: p16,
        inStock: isCupInStock('16oz', isColdDrink, cupSizesStock),
      });
    }
    return list;
  }, [isSmoothie, price, price_8oz, price_12oz, price_16oz, cupSizesStock, isColdDrink]);

  const availableSizes = useMemo(() => {
    return allConfiguredSizes.filter((sz) => sz.inStock);
  }, [allConfiguredSizes]);

  const isTemperatureChosen =
    !supportsTemperatureOption || selectedTemperature === 'Caliente' || selectedTemperature === 'Frío';

  const hasConfiguredSizes = allConfiguredSizes.length > 0;
  const isSmoothieCupInStock = !isSmoothie || isCupInStock('12oz', true, cupSizesStock);
  const isOutOfCupStock =
    isCafeteria &&
    ((hasConfiguredSizes && availableSizes.length === 0) || !isSmoothieCupInStock);

  // Auto-seleccionar tamaño cuando solo hay 1 medida con stock disponible
  useEffect(() => {
    if (open && isTemperatureChosen && availableSizes.length === 1 && !selectedSize) {
      setSelectedSize(availableSizes[0].size);
    }
  }, [open, availableSizes, selectedSize, isTemperatureChosen]);

  // Si un extra seleccionado se queda sin stock, quitarlo de la selección
  useEffect(() => {
    setSelectedExtraIds((prev) =>
      prev.filter((id) => {
        const extra = allowedCafeteriaExtras.find((e) => e.id === id);
        return extra ? extra.inStock : true;
      })
    );
  }, [allowedCafeteriaExtras]);

  // Validaciones de selección obligatoria
  const isSizeRequired = allConfiguredSizes.length > 0;
  const isSizeValid =
    !isSizeRequired ||
    (Boolean(selectedSize) && availableSizes.some((sz) => sz.size === selectedSize)) ||
    (availableSizes.length === 1 && !selectedSize);

  const isVarietyRequired = cafeteriaProductOptions.length > 0;
  const isVarietyValid = !isVarietyRequired || Boolean(selectedVariety);
  const showsCupNameField =
    isSmoothie || (category !== 'pasteleria' && category !== 'Pastelería');
  const isCupNameValid =
    !showsCupNameField || !requiresCupName || Boolean(vasoName.trim());
  const isCinnamonChoiceValid = !isCappuccino || !supportsCinnamonOption || cinnamonChoiceMade;

  const isCafeteriaValid =
    isTemperatureChosen &&
    !isOutOfCupStock &&
    isSizeValid &&
    isVarietyValid &&
    isCinnamonChoiceValid &&
    isCupNameValid;
  const hasCafeteriaPrompt = !isCafeteriaValid && !isOutOfCupStock;
  const temperatureStepNumber = supportsTemperatureOption ? 1 : 0;
  const sizeStepNumber = temperatureStepNumber + 1;
  const varietyStepNumber = sizeStepNumber + 1;
  const cinnamonStepNumber = varietyStepNumber + (isVarietyRequired ? 1 : 0);
  const cupNameStepNumber = cinnamonStepNumber + (isCappuccino && supportsCinnamonOption ? 1 : 0);
  const stepTitleStyle = {
    fontSize: 13.5,
    fontWeight: 850,
    color: '#1e293b',
    textTransform: 'uppercase',
    letterSpacing: '0.4px',
  };
  const stepSectionStyle = {
    padding: '11px',
    borderRadius: 12,
    border: '1px solid #e2e8f0',
    background: '#ffffff',
    boxShadow: '0 1px 2px rgba(15, 23, 42, 0.035)',
  };

  const basePrice = useMemo(() => {
    if (isSmoothie) {
      return Number(price) || Number(price_12oz) || 7500;
    }
    if (availableSizes.length > 1) {
      const selectedSizeObj = availableSizes.find((sz) => sz.size === selectedSize);
      return selectedSizeObj ? selectedSizeObj.price : availableSizes[0]?.price || 0;
    }
    if (availableSizes.length === 1) {
      return availableSizes[0].price;
    }
    return price || 0;
  }, [isSmoothie, availableSizes, selectedSize, price, price_12oz]);

  // Suma total de los adicionales seleccionados (usando el campo price_extra plano de cada registro extra)
  const extrasPriceTotal = useMemo(() => {
    let tot = 0;
    for (const extraId of selectedExtraIds) {
      const extra = allowedCafeteriaExtras.find((e) => e.id === extraId);
      if (extra && extra.inStock) {
        tot += Number(extra.price_extra || 0);
      }
    }
    return tot;
  }, [selectedExtraIds, allowedCafeteriaExtras]);

  const totalPrice = useMemo(() => {
    return basePrice + extrasPriceTotal;
  }, [basePrice, extrasPriceTotal]);

  const toggleExtra = (extraId) => {
    const extra = allowedCafeteriaExtras.find((e) => e.id === extraId);
    if (extra && !extra.inStock) return;
    setSelectedExtraIds((prev) =>
      prev.includes(extraId) ? prev.filter((id) => id !== extraId) : [...prev, extraId]
    );
  };

  const handleCafeteriaSubmit = () => {
    if (!isCafeteriaValid) return;

    const selectedSizeObj =
      availableSizes.length > 1
        ? availableSizes.find((sz) => sz.size === selectedSize)
        : availableSizes.length === 1
          ? availableSizes[0]
          : null;

    const extrasList = [];
    for (const extraId of selectedExtraIds) {
      const extra = allowedCafeteriaExtras.find((e) => e.id === extraId);
      if (extra) {
        const extraPrice = Number(extra.price_extra || 0);
        if (extraPrice > 0) {
          extrasList.push(`${extra.name} (+$${extraPrice})`);
        } else {
          extrasList.push(extra.name);
        }
      }
    }
    if (isCappuccino && withCinnamon && !extrasList.some((e) => /canela/i.test(e))) {
      extrasList.push('Canela');
    }

    const isSinCafeSelected = Boolean(supportsSinCafeOption && !withCoffee);

    if (isSinCafeSelected && !extrasList.some((e) => /sin\s*caf/i.test(e))) {
      extrasList.push('Sin café');
    }

    const hasCinnamonSelected =
      (isCappuccino && withCinnamon) ||
      extrasList.some((e) => /canela/i.test(e));

    const flavorLabel =
      selectedFlavor?.label ||
      selectedFlavor?.value ||
      (typeof selectedFlavor === 'string' ? selectedFlavor : '') ||
      selectedVariety ||
      '';

    const finalSabores = flavorLabel ? [flavorLabel] : [];

    const isFrio = supportsTemperatureOption ? selectedTemperature === 'Frío' : isInherentlyCold;
    let finalProductName = name;
    const isCookieItem =
      normalizedName.includes('cookie') ||
      normalizedName.includes('galletita') ||
      String(category || '').toLowerCase().includes('cookie');
    if (isCookieItem && flavorLabel) {
      const cleanFlavor = flavorLabel.charAt(0).toUpperCase() + flavorLabel.slice(1);
      finalProductName = `Cookie ${cleanFlavor}`;
    } else if (isSmoothie && flavorLabel) {
      const cleanFlavor = flavorLabel.charAt(0).toUpperCase() + flavorLabel.slice(1);
      finalProductName = `Smoothie ${cleanFlavor}`;
    } else if (isFrappe && !/frapp[eé]/i.test(finalProductName)) {
      finalProductName = `Frappe ${finalProductName}`;
    } else if (isFrio && !isInherentlyCold) {
      const baseIcedName = String(name || '')
        .replace(/^iced\s+/i, '')
        .replace(/\s*\(fr[ií]o\)\s*$/i, '')
        .trim();
      finalProductName = `Iced ${baseIcedName}`;
    }
    const finalSizeLabel = isSmoothie
      ? '12oz'
      : selectedSizeObj
        ? getCleanSizeLabel(selectedSizeObj.label)
        : '';

    const hasAlmendrasSelected = extrasList.some((e) => /almendra/i.test(e));

    const finalNote = hasNote && noteText.trim() ? noteText.trim() : '';

    const isMiniTorta =
      normalizedName.includes('mini torta') ||
      normalizedName.includes('minitorta') ||
      normalizedName.includes('torta');

    const isCafItem = !isMiniTorta && Boolean(
      isCafeteria ||
      category === 'clasico' ||
      category === 'frio' ||
      category === 'cold' ||
      category === 'frappe' ||
      category === 'smoothie' ||
      isSmoothie ||
      category === 'pasteleria' ||
      category === 'Cafetería' ||
      category === 'cafeteria' ||
      String(category || '').toLowerCase().includes('pasteler') ||
      String(category || '').toLowerCase().includes('cookie') ||
      String(name || '').toLowerCase().includes('cookie') ||
      String(name || '').toLowerCase().includes('medialuna') ||
      String(name || '').toLowerCase().includes('croissant') ||
      String(name || '').toLowerCase().includes('budin') ||
      String(name || '').toLowerCase().includes('alfajor') ||
      String(name || '').toLowerCase().includes('tostado')
    );

    dispatch(
      addToCart({
        id: uniqid(),
        name: finalProductName,
        price: totalPrice,
        category: category || 'Cafetería',
        size: finalSizeLabel,
        temperature: isSmoothie || isFrio ? 'Frío' : 'Caliente',
        isCold: isSmoothie || isFrio || isInherentlyCold,
        extras: extrasList,
        canela: hasCinnamonSelected,
        withCinnamon: hasCinnamonSelected,
        leche_almendras: hasAlmendrasSelected,
        withAlmondMilk: hasAlmendrasSelected,
        sinCafe: isSinCafeSelected,
        withoutCoffee: isSinCafeSelected,
        isSinCafe: isSinCafeSelected,
        vaso: formatCupNameForOrder(vasoName),
        sabores: finalSabores,
        smoothieFlavor: isSmoothie ? flavorLabel : undefined,
        sabor: flavorLabel || undefined,
        isCafeteria: isCafItem,
        ...(finalNote ? { note: finalNote, listdetalle: finalNote } : {}),
      })
    );

    // Reset options
    setSelectedSize('');
    setSelectedTemperature(supportsTemperatureOption ? '' : 'Caliente');
    setSelectedVariety('');
    setSelectedFlavor(null);
    setSelectedExtraIds([]);
    setWithCinnamon(false);
    setCinnamonChoiceMade(false);
    setWithCoffee(true);
    setIsExtrasExpanded(false);
    setVasoName('');
    setRequiresCupName(true);
    setHasNote(false);
    setNoteText('');
    setOpen(false);
  };

  const handleDirectAdd = () => {
    const finalPrice = availableSizes.length > 0 ? availableSizes[0].price : price || 0;
    const sizeLabel = availableSizes.length === 1 ? getCleanSizeLabel(availableSizes[0].label) : '';
    const isMiniTorta =
      normalizedName.includes('mini torta') ||
      normalizedName.includes('minitorta') ||
      normalizedName.includes('torta');
    const isCafItem = !isMiniTorta && Boolean(
      isCafeteria ||
      category === 'clasico' ||
      category === 'frio' ||
      category === 'cold' ||
      category === 'frappe' ||
      category === 'smoothie' ||
      category === 'pasteleria' ||
      category === 'Cafetería' ||
      category === 'cafeteria' ||
      String(category || '').toLowerCase().includes('pasteler') ||
      String(category || '').toLowerCase().includes('cookie') ||
      String(name || '').toLowerCase().includes('cookie') ||
      String(name || '').toLowerCase().includes('medialuna') ||
      String(name || '').toLowerCase().includes('croissant') ||
      String(name || '').toLowerCase().includes('budin') ||
      String(name || '').toLowerCase().includes('alfajor') ||
      String(name || '').toLowerCase().includes('tostado')
    );
    let finalDirectName = name;
    if (isFrappe && !/frapp[eé]/i.test(finalDirectName)) {
      finalDirectName = `Frappe ${finalDirectName}`;
    }
    dispatch(
      addToCart({
        id: uniqid(),
        name: finalDirectName,
        price: finalPrice,
        category: category || 'Cafetería',
        size: sizeLabel,
        extras: [],
        vaso: '',
        isCafeteria: isCafItem,
      })
    );
  };

  // --- Apertura/cierre del modal ---
  useEffect(() => {
    // aplica en <html> y <body> por compatibilidad
    document.body.classList.toggle('modal-open', open);

    return () => {
      document.body.classList.remove('modal-open');
    };
  }, [open]);

  // Máximo de sabores por producto (1kg -> 4, 1/2kg -> 3, 1/4kg -> 3, etc.)
  const maxSabores = useMemo(() => {
    const nm = (normalizedName || '').replace(/\s+/g, '');
    if (nm.includes('1kg') || nm.includes('1kilo')) return 4;
    if (nm.includes('1/2') || nm.includes('medio')) return 3;
    if (nm.includes('1/4') || nm.includes('cuarto')) return 3;
    if (nm.includes('cucurucho') || nm.includes('vasito') || nm.includes('cono')) return 2;
    return 3;
  }, [normalizedName]);

  const isPaleta = category === 'Paletas';
  const hasSpecificFlavor = hasSpecificFlavorInName(normalizedName);

  const isPaletaDubai =
    (isPaleta || normalizedName.includes('paleta')) &&
    /dubai/i.test(normalizedName) &&
    !hasSpecificFlavor;

  const isPaletaClasica =
    (isPaleta || normalizedName.includes('paleta')) &&
    /(clasica|clásica)/i.test(normalizedName) &&
    !hasSpecificFlavor;

  const isPaletaGeneric = isPaleta && !hasSpecificFlavor;

  const productWithOptionsKey = getMatchedProductOptionKey(normalizedName);
  const hasCustomOptions = Boolean(productWithOptionsKey);

  const isSingleFlavorSelect =
    isPaletaGeneric ||
    isPaletaDubai ||
    isPaletaClasica ||
    parsedDirectOptions.length > 0 ||
    hasCustomOptions ||
    cafeteriaProductOptions.length > 0;

  const getOptions = () => {
    let result = [];

    // 1. Opciones directas desde el registro del producto en PocketBase (campo JSON options)
    if (parsedDirectOptions.length > 0) {
      result = parsedDirectOptions;
    } else {
      if (isPaletaDubai) {
        result = dubai.map((s) => ({ value: s, label: s }));
      } else if (isPaletaClasica) {
        result = clasica.map((s) => ({ value: s, label: s }));
      } else if (hasCustomOptions && PRODUCT_OPTIONS[productWithOptionsKey]) {
        result = PRODUCT_OPTIONS[productWithOptionsKey].map((o) => ({
          value: o,
          label: o,
        }));
      } else if (cafeteriaProductOptions.length > 0) {
        result = cafeteriaProductOptions;
      } else {
        result = groupOptions.length > 0 ? groupOptions : flatOptions;
      }
    }

    // Ordenar alfabéticamente respetando y manteniendo las categorías
    if (Array.isArray(result)) {
      return result.map((item) => {
        if (item && Array.isArray(item.options)) {
          return {
            ...item,
            options: [...item.options].sort((a, b) =>
              (a.label || a.value || '').localeCompare(b.label || b.value || '', 'es', {
                sensitivity: 'base',
              })
            ),
          };
        }
        return item;
      });
    }

    return result;
  };

  // --- Form ---
  const { control, register, handleSubmit, setError, clearErrors, watch, reset, getValues } = useForm({
    defaultValues: {
      sabores: [{ value: '' }], // siempre al menos 1
      detalle: '',
      usarDetalle: false,
    },
  });

  const { fields, append, remove, replace } = useFieldArray({
    control,
    name: 'sabores',
  });

  const watchedSabores = watch('sabores');

  // Al abrir, reseteo a 1 sabor y sincronizo contadores con el carrito
  const openModal = () => {
    replace([{ value: '' }]);
    const existingInCart = cartItems.find((it) => it.id === id);
    if (existingInCart?.saboresBreakdown) {
      setFlavorCounts(existingInCart.saboresBreakdown);
    } else {
      setFlavorCounts({});
    }
    setHasNote(Boolean(existingInCart?.note || existingInCart?.listdetalle));
    setNoteText(existingInCart?.note || existingInCart?.listdetalle || '');
    reset((curr) => ({ ...curr, usarDetalle: false, detalle: '' }));
    setSelectedTemperature(supportsTemperatureOption ? '' : 'Caliente');
    setIsExtrasExpanded(false);
    setRequiresCupName(true);
    setOpen(true);
  };

  const isHeladoProduct =
    !isMilkshake &&
    (category === 'Helado' ||
      normalizedName.includes('1/4') ||
      normalizedName.includes('1/2') ||
      normalizedName.includes('1 kg') ||
      normalizedName.includes('1kg'));

  useEffect(() => {
    if (!open || !isHeladoProduct) return undefined;

    const handleFlavorCountShortcut = (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey || !/^[1-9]$/.test(event.key)) return;

      const target = event.target;
      const tagName = String(target?.tagName || '').toLowerCase();
      if (tagName === 'textarea' || target?.isContentEditable) return;

      const requestedCount = Number(event.key);
      if (requestedCount > maxSabores) return;

      const currentFlavors = getValues('sabores') || [];
      replace(
        Array.from({ length: requestedCount }, (_, index) => currentFlavors[index] || { value: '' })
      );
      clearErrors('sabores');
      event.preventDefault();
    };

    window.addEventListener('keydown', handleFlavorCountShortcut);
    return () => window.removeEventListener('keydown', handleFlavorCountShortcut);
  }, [open, isHeladoProduct, maxSabores, getValues, replace, clearErrors]);

  const selectedFlavorsCount = (watchedSabores || [])
    .map((s) => (typeof s === 'string' ? s : s?.value || s?.label))
    .filter((s) => typeof s === 'string' && s.trim().length > 0).length;
  const hasNoFlavorsSelected = selectedFlavorsCount === 0;
  const isOmitirHeladoHovered = isHeladoProduct && hasNoFlavorsSelected && isHoveredSubmit;

  const closeModal = () => {
    setFlavorCounts({});
    setSelectedFlavor(null);
    setHasNote(false);
    setNoteText('');
    setIsHoveredSubmit(false);
    setShowFlavorShortcutInfo(false);
    setIsFlavorShortcutInfoHovered(false);
    setIsExtrasExpanded(false);
    setRequiresCupName(true);
    setOpen(false);
  };

  // Evito duplicados y vacíos (permitiendo omitir sabores en helados)
  const onSubmit = ({ sabores, usarDetalle, detalle }) => {
    const lista = (sabores || [])
      .map((s) => (typeof s === 'string' ? s : s?.value || s?.label))
      .filter((s) => typeof s === 'string' && s.trim().length > 0);

    if (!lista.length) {
      if (isHeladoProduct) {
        // Omitir sabores permitido para helados (1/4, 1/2, 1kg)
        const uid = uniqid();
        const finalNote = (hasNote && noteText.trim()) || (usarDetalle ? detalle?.trim() : '');
        const payload = finalNote
          ? { name, id: uid, price, sabores: [], category, note: finalNote, listdetalle: finalNote }
          : { name, id: uid, price, sabores: [], category };

        dispatch(addToCart(payload));
        setHasNote(false);
        setNoteText('');
        closeModal();
        return;
      }

      setError('sabores.0', { type: 'required', message: 'Elegí un sabor' });
      return;
    }

    // duplicados
    const set = new Set(lista.map((x) => x.trim().toLowerCase()));
    if (set.size !== lista.length) {
      setError('sabores', { type: 'validate', message: 'No repitas sabores' });
      return;
    }

    const uid = uniqid();
    const finalNote = (hasNote && noteText.trim()) || (usarDetalle ? detalle?.trim() : '');
    const payload = finalNote
      ? { name, id: uid, price, sabores: lista, category, note: finalNote, listdetalle: finalNote }
      : { name, id: uid, price, sabores: lista, category };

    dispatch(addToCart(payload));
    setHasNote(false);
    setNoteText('');
    closeModal();
  };

  // Añadir/quitar sabor
  const addSabor = () => {
    if (fields.length < maxSabores) {
      append({ value: '' });
      clearErrors('sabores');
    }
  };

  const selectStylesFix = useMemo(
    () => ({
      ...selectCompact,
      control: (base, state) => ({
        ...base,
        background: state.isFocused ? '#fffafb' : '#ffffff',
        borderColor: state.isFocused ? '#8f0021' : '#dbe0e8',
        borderWidth: '1.5px',
        boxShadow: state.isFocused ? '0 0 0 3px rgba(143,0,33,.11)' : '0 1px 3px rgba(15,23,42,.035)',
        minHeight: 42,
        height: 42,
        borderRadius: 10,
        transition: 'all 0.15s ease',
        fontSize: 13,
        fontFamily: 'Inter, sans-serif',
      }),
      singleValue: (base) => ({
        ...base,
        color: '#111', // ← texto seleccionado visible
        fontWeight: 700,
        fontFamily: 'Inter, sans-serif',
      }),
      input: (base) => ({
        ...base,
        color: '#111',
        fontFamily: 'Inter, sans-serif', // ← caret / texto al tipear
      }),
      placeholder: (base) => ({
        ...base,
        color: '#9aa3b2', // ← placeholder gris legible
        fontWeight: 500,
        fontFamily: 'Inter, sans-serif',
      }),
      option: (base, state) => ({
        ...base,
        color: state.isSelected ? '#fff' : '#1e293b',
        background: state.isSelected ? '#6b0019' : state.isFocused ? '#fff1f3' : '#fff',
        fontWeight: state.isSelected ? 800 : 600,
        padding: '9px 11px',
        fontFamily: 'Inter, sans-serif', // hover suave
      }),
      menu: (base) => ({
        ...base,
        zIndex: 9999,
        borderRadius: 12,
        overflow: 'hidden',
        border: '1px solid #e2e8f0',
        boxShadow: '0 12px 28px rgba(15,23,42,.16)',
        fontFamily: 'Inter, sans-serif', // evita quedar tapado
      }),
      menuList: (base) => ({ ...base, padding: 4, maxHeight: 230 }),
      menuPortal: (base) => ({ ...base, zIndex: 100100 }),
    }),
    []
  );

  // El selector de sabores de helado puede aprovechar la pantalla completa sin
  // invadir la barra fija para ir al pedido.
  const flavorSelectStyles = useMemo(
    () => ({
      ...selectStylesFix,
      menu: (base) => ({
        ...base,
        zIndex: 9999,
        marginTop: 0,
        marginBottom: 16,
        borderRadius: '0 0 14px 14px',
        overflow: 'hidden',
        border: '1px solid #e2e8f0',
        boxShadow: '0 12px 28px rgba(15,23,42,.16)',
      }),
      menuList: (base) => ({
        ...base,
        padding: 4,
        // Conserva margen respecto del borde y de la barra inferior del POS.
        maxHeight: 'min(520px, calc(100vh - 236px))',
        borderRadius: '0 0 13px 13px',
      }),
      groupHeading: (base) => ({
        ...base,
        margin: 0,
        padding: '9px 10px 5px',
        color: '#8f0021',
        fontFamily: 'Inter, sans-serif',
        fontSize: 10,
        fontWeight: 850,
        letterSpacing: '.06em',
        textTransform: 'uppercase',
      }),
    }),
    [selectStylesFix]
  );

  const hasFlavors = flatOptions.length > 0 || groupOptions.length > 0;

  const shouldOpenModal =
    isMilkshake ||
    isHeladoProduct ||
    isPaletaGeneric ||
    isPaletaDubai ||
    isPaletaClasica ||
    parsedDirectOptions.length > 0 ||
    cafeteriaProductOptions.length > 0;

  const isSimplePasteleriaWithFlavors =
    isPasteleriaOrFood &&
    !isSmoothie &&
    availableSizes.length <= 1 &&
    allowedCafeteriaExtras.length === 0 &&
    !isMilkshake &&
    cafeteriaProductOptions.length > 0;

  if ((isCafeteria || isCafeItem) && !isSimplePasteleriaWithFlavors) {
    const needsModal =
      isOutOfCupStock ||
      allConfiguredSizes.length > 0 ||
      supportsTemperatureOption ||
      supportsCinnamonOption ||
      supportsSinCafeOption ||
      isMilkshake ||
      isSmoothie ||
      cafeteriaProductOptions.length > 0 ||
      parsedDirectOptions.length > 0 ||
      allowedCafeteriaExtras.length > 0 ||
      Boolean(name_vaso);
    const singlePrice = availableSizes.length > 0 ? availableSizes[0].price : price || 0;

    return (
      <>
        <CardProductStyled
          $accent="#4d0012"
          onClick={() => {
            if (!productAvailable) return;
            if (isOutOfCupStock) {
              setWithCinnamon(false);
              setCinnamonChoiceMade(false);
              setWithCoffee(true);
              setOpen(true);
              return;
            }
            if (needsModal) {
              setSelectedSize(isSmoothie ? '12oz' : '');
              setSelectedTemperature(supportsTemperatureOption ? '' : 'Caliente');
              setSelectedVariety('');
              setSelectedFlavor(null);
              setSelectedExtraIds([]);
              setWithCinnamon(false);
              setCinnamonChoiceMade(false);
              setWithCoffee(true);
              setVasoName('');
              setHasNote(false);
              setNoteText('');
              setOpen(true);
            } else {
              handleDirectAdd();
            }
          }}
          style={{
            opacity: isOutOfCupStock || !productAvailable ? 0.65 : 1,
            position: 'relative',
          }}
          $isElectron={isElectron}
        >
          <div className="left">
            <span className="name">{name?.trim()}</span>
            {temperatureBadge}
            <ProductInfoIcon product={productInfoData} size="small" />
            {isOutOfCupStock && (
              <span
                style={{
                  display: 'inline-block',
                  fontSize: 10,
                  fontWeight: 800,
                  background: '#fee2e2',
                  color: '#b91c1c',
                  border: '1px solid #fca5a5',
                  padding: '1px 5px',
                  borderRadius: 5,
                  marginTop: 3,
                  width: 'fit-content',
                }}
              >
                Sin vasos
              </span>
            )}
          </div>
        </CardProductStyled>

        {open &&
          createPortal(
            <>
              <Background
                onClick={() => {
                  setSelectedSize('');
                  setSelectedVariety('');
                  setSelectedFlavor(null);
                  setSelectedExtraIds([]);
                  setWithCinnamon(false);
                  setCinnamonChoiceMade(false);
                  setIsExtrasExpanded(false);
                  setVasoName('');
                  setHasNote(false);
                  setNoteText('');
                  setOpen(false);
                }}
              />
              <WindowProductStyled
                onSubmit={(e) => {
                  e.preventDefault();
                  handleCafeteriaSubmit();
                }}
              >
                <Header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, padding: '10px 14px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', minWidth: 0, flex: '1 1 auto', gap: 6 }}>
                    <a
                      style={{
                        fontSize: 18,
                        fontWeight: 800,
                        color: '#1e1e2d',
                        letterSpacing: '-0.02em',
                        lineHeight: 1.15,
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        wordBreak: 'break-word',
                      }}
                    >
                      {modalTitle}
                    </a>
                    {modalTemperature && (
                      <span
                        title={modalTemperature === 'Frío' ? 'Bebida fría' : 'Bebida caliente'}
                        aria-label={modalTemperature === 'Frío' ? 'Bebida fría' : 'Bebida caliente'}
                        style={{ display: 'inline-flex', flexShrink: 0 }}
                      >
                        {modalTemperature === 'Frío' ? (
                          <Snowflake size={18} strokeWidth={2.4} color="#0284c7" />
                        ) : (
                          <Flame size={18} strokeWidth={2.4} color="#b91c1c" />
                        )}
                      </span>
                    )}
                    {isSmoothie && (
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 800,
                          color: '#be185d',
                          background: '#fdf2f8',
                          border: '1px solid #fbcfe8',
                          padding: '2px 8px',
                          borderRadius: 6,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        🍓 Frozen
                      </span>
                    )}
                    <ProductInfoIcon product={productInfoData} selectedSize={selectedSize} size="normal" />
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                    {/* Switch Boolean Caliente / Frío (más grande) */}
                    {false && supportsTemperatureOption && (
                      <div
                        onClick={() => handleTemperatureChange(selectedTemperature === 'Frío' ? 'Caliente' : 'Frío')}
                        title={`Cambiar a ${selectedTemperature === 'Frío' ? 'Caliente' : 'Frío'}`}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          background: selectedTemperature === 'Frío' ? '#e0f2fe' : '#fef2f2',
                          border: `2px solid ${selectedTemperature === 'Frío' ? '#0284c7' : '#991b1b'}`,
                          padding: '3px 8px 3px 10px',
                          borderRadius: 22,
                          cursor: 'pointer',
                          userSelect: 'none',
                          boxShadow: selectedTemperature === 'Frío'
                            ? '0 2px 8px rgba(2,132,199,0.22)'
                            : '0 2px 8px rgba(153,27,27,0.22)',
                          transition: 'all 0.15s ease',
                        }}
                      >
                        <span
                          style={{
                            fontSize: 12.5,
                            fontWeight: 800,
                            color: selectedTemperature === 'Frío' ? '#0284c7' : '#991b1b',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 5,
                          }}
                        >
                          {selectedTemperature === 'Frío' ? (
                            <Snowflake size={14} strokeWidth={2.4} style={{ color: '#0284c7' }} />
                          ) : (
                            <Flame size={14} strokeWidth={2.4} style={{ color: '#991b1b' }} />
                          )}
                          {selectedTemperature === 'Frío' ? 'Frío' : 'Caliente'}
                        </span>
                        {/* Switch pill visual */}
                        <div
                          style={{
                            width: 32,
                            height: 18,
                            borderRadius: 10,
                            background: selectedTemperature === 'Frío' ? '#0284c7' : '#991b1b',
                            position: 'relative',
                            transition: 'background 0.15s ease',
                          }}
                        >
                          <div
                            style={{
                              width: 14,
                              height: 14,
                              borderRadius: '50%',
                              background: '#fff',
                              position: 'absolute',
                              top: 2,
                              left: selectedTemperature === 'Frío' ? 16 : 2,
                              transition: 'left 0.15s ease',
                              boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
                            }}
                          />
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSize('');
                        setSelectedVariety('');
                        setSelectedFlavor(null);
                        setSelectedExtraIds([]);
                        setWithCinnamon(false);
                        setCinnamonChoiceMade(false);
                        setIsExtrasExpanded(false);
                        setVasoName('');
                        setHasNote(false);
                        setNoteText('');
                        setOpen(false);
                      }}
                      style={{
                        background: '#f1f5f9',
                        color: '#64748b',
                        border: 'none',
                        borderRadius: 8,
                        width: 30,
                        height: 30,
                        fontSize: 14,
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        transition: 'all 0.15s ease',
                        flexShrink: 0,
                      }}
                      title="Cerrar ventana"
                    >
                      <X size={16} strokeWidth={2.5} />
                    </button>
                  </div>
                </Header>

                <div
                  style={{
                    padding: '10px 12px',
                    overflowY: 'auto',
                    flex: '1 1 auto',
                    maxHeight: 'min(480px, calc(86vh - 100px))',
                    scrollbarWidth: 'none',
                    msOverflowStyle: 'none',
                  }}
                >
                  {supportsTemperatureOption && (
                    <section style={{ ...stepSectionStyle, marginBottom: 14 }}>
                      <div style={{ ...stepTitleStyle, marginBottom: 8 }}>
                        {temperatureStepNumber}. Tipo de bebida <span style={{ color: '#e11d48' }}>*</span>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                        {[
                          { value: 'Caliente', label: 'Caliente', hint: 'Vaso para café', icon: Flame, color: '#991b1b', bg: '#fef2f2', border: '#fecaca' },
                          { value: 'Frío', label: 'Fría', hint: 'Con hielo', icon: Snowflake, color: '#0369a1', bg: '#f0f9ff', border: '#bae6fd' },
                        ].map(({ value, label, hint, icon: Icon, color, bg, border }) => {
                          const active = selectedTemperature === value;
                          return (
                            <button key={value} type="button" onClick={() => handleTemperatureChange(value)} style={{ minHeight: 68, borderRadius: 11, border: `2px solid ${active ? color : border}`, background: active ? bg : '#fff', color, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontFamily: 'Inter, sans-serif', boxShadow: active ? `0 3px 10px ${color}22` : '0 1px 3px rgba(0,0,0,.04)', transition: 'all .15s ease', position: 'relative', boxSizing: 'border-box' }}>
                              <Icon size={21} strokeWidth={2.4} />
                              <span style={{ display: 'grid', textAlign: 'left', gap: 2 }}><strong style={{ fontSize: 14 }}>{label}</strong><span style={{ fontSize: 10.5, fontWeight: 650, opacity: .8 }}>{hint}</span></span>
                              {active && <span style={{ position: 'absolute', top: 6, right: 6, width: 17, height: 17, borderRadius: '50%', background: color, color: '#fff', display: 'grid', placeItems: 'center' }}><Check size={12} strokeWidth={3} /></span>}
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  )}

                  {/* Selección de Tamaño con Gran Protagonismo */}
                  {allConfiguredSizes.length > 0 && (
                    <div style={{ ...stepSectionStyle, marginBottom: 14, opacity: isTemperatureChosen ? 1 : 0.45, transition: 'opacity .15s ease' }}>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          marginBottom: 8,
                        }}
                      >
                        <span
                          style={stepTitleStyle}
                        >
                          {sizeStepNumber}. Tamaño del vaso <span style={{ color: '#e11d48' }}>*</span>
                        </span>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            color: '#475569',
                            background: '#f1f5f9',
                            padding: '2px 8px',
                            borderRadius: 6,
                            border: '1px solid #cbd5e1',
                            visibility: selectedSize ? 'visible' : 'hidden',
                            minWidth: 52,
                            textAlign: 'center',
                          }}
                        >
                          {allConfiguredSizes.find((s) => s.size === selectedSize)?.label || 'Tamaño'}
                        </span>
                      </div>

                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: `repeat(${allConfiguredSizes.length}, 1fr)`,
                          gap: 6,
                        }}
                      >
                        {allConfiguredSizes.map((sz) => {
                          const isSelected = selectedSize === sz.size;
                          const inStock = sz.inStock && isTemperatureChosen;
                          const isColdSelection = isColdDrink;
                          const selectedAccent = isColdSelection ? '#0284c7' : '#4d0012';
                          const selectedText = isColdSelection ? '#0369a1' : '#4d0012';
                          const selectedBackground = isColdSelection ? '#f0f9ff' : '#fff5f7';
                          const selectedShadow = isColdSelection
                            ? '0 3px 10px rgba(2, 132, 199, 0.15)'
                            : '0 3px 10px rgba(77, 0, 18, 0.15)';
                          const iconSize = sz.size === '8oz' ? 14 : sz.size === '12oz' ? 16 : 18;
                          const CupIcon = isColdSelection ? CupSoda : Coffee;
                          const iconColor = !inStock ? '#9ca3af' : isSelected ? selectedAccent : '#475569';

                          return (
                            <button
                              key={sz.size}
                              type="button"
                              disabled={!inStock}
                              onClick={() => inStock && setSelectedSize(sz.size)}
                              title={
                                !inStock
                                  ? !isTemperatureChosen
                                    ? 'Primero elegí si la bebida es caliente o fría'
                                    : selectedTemperature === 'Frío' && sz.size === '8oz'
                                      ? 'Las bebidas frías no se sirven en 8oz'
                                      : 'Sin stock de vasos para esta medida'
                                  : ''
                              }
                              style={{
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                justifyContent: 'center',
                                padding: '6px 4px',
                                borderRadius: 10,
                                border: '2px solid',
                                borderColor: !inStock
                                  ? '#e4e4e7'
                                  : isSelected
                                    ? selectedAccent
                                    : '#e2e8f0',
                                background: !inStock
                                  ? '#f4f4f5'
                                  : isSelected
                                    ? selectedBackground
                                    : '#ffffff',
                                boxShadow: isSelected
                                  ? selectedShadow
                                  : '0 1px 3px rgba(0, 0, 0, 0.04)',
                                cursor: inStock ? 'pointer' : 'not-allowed',
                                transition: 'all 0.15s ease',
                                opacity: inStock ? 1 : 0.5,
                                outline: 'none',
                                position: 'relative',
                                boxSizing: 'border-box',
                              }}
                            >
                              {/* Fila superior: Ícono y Nombre */}
                              <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 2 }}>
                                <span
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    color: iconColor,
                                    lineHeight: 1,
                                    transition: 'transform 0.15s ease',
                                    transform: isSelected ? 'scale(1.1)' : 'scale(1)',
                                  }}
                                >
                                  <CupIcon size={iconSize} strokeWidth={2.2} />
                                </span>
                                <span
                                  style={{
                                    fontSize: 13,
                                    fontWeight: 800,
                                    color: !inStock ? '#9ca3af' : isSelected ? selectedText : '#1e293b',
                                    textDecoration: inStock ? 'none' : 'line-through',
                                  }}
                                >
                                  {sz.name || sz.label}
                                </span>
                              </div>

                              {/* Onzas (8 oz, 12 oz, 16 oz) */}
                              <span
                                style={{
                                  fontSize: 10.5,
                                  fontWeight: 600,
                                  color: !inStock ? '#a1a1aa' : isSelected ? selectedText : '#64748b',
                                  marginBottom: 4,
                                }}
                              >
                                {sz.oz || sz.size}
                              </span>

                              {/* Precio destacado */}
                              {sz.price > 0 && (
                                <span
                                  style={{
                                    fontSize: 11.5,
                                    fontWeight: 800,
                                    color: !inStock
                                      ? '#a1a1aa'
                                      : isSelected
                                        ? selectedText
                                        : '#475569',
                                    background: isSelected
                                      ? isColdSelection
                                        ? 'rgba(2, 132, 199, 0.09)'
                                        : 'rgba(77, 0, 18, 0.09)'
                                      : '#f1f5f9',
                                    padding: '1px 6px',
                                    borderRadius: 5,
                                    border: isSelected
                                      ? isColdSelection
                                        ? '1px solid rgba(2, 132, 199, 0.16)'
                                        : '1px solid rgba(77, 0, 18, 0.15)'
                                      : '1px solid #e2e8f0',
                                    textDecoration: inStock ? 'none' : 'line-through',
                                    width: '88%',
                                    textAlign: 'center',
                                  }}
                                >
                                  ${sz.price.toLocaleString('es-AR')}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      opacity: isTemperatureChosen && isSizeValid ? 1 : 0.4,
                      pointerEvents: isTemperatureChosen && isSizeValid ? 'auto' : 'none',
                      transition: 'opacity .15s ease',
                    }}
                  >
                  {/* Selector opcional de Sabor de Helado para Milkshake */}
                  {isMilkshake && iceCreamFlavorOptions.length > 0 && (
                    <div style={{ marginBottom: 16 }}>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          marginBottom: 6,
                        }}
                      >
                        <span
                          style={{
                            fontSize: 12.5,
                            fontWeight: 700,
                            color: '#1e293b',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                          }}
                        >
                          <IceCreamCone size={15} strokeWidth={2.2} style={{ color: '#4d0012' }} /> Sabor de helado
                        </span>
                        <span
                          style={{
                            fontSize: 10.5,
                            fontWeight: 700,
                            color: '#64748b',
                            background: '#f1f5f9',
                            padding: '2px 8px',
                            borderRadius: 6,
                          }}
                        >
                          Opcional
                        </span>
                      </div>
                      <SelectStyles
                        placeholder="Ingresá el sabor elegido..."
                        options={iceCreamFlavorOptions}
                        value={selectedFlavor}
                        onChange={(opt) => setSelectedFlavor(opt)}
                        isClearable
                        styles={selectStylesFix}
                        menuPortalTarget={document.body}
                        menuPosition="fixed"
                        menuShouldScrollIntoView={false}
                        noOptionsMessage={() => 'No se encontraron sabores'}
                      />
                    </div>
                  )}

                  {/* Selector de Variedad / Sabor para otros productos de Cafetería (Cookies, Pastelería, etc.) */}
                  {cafeteriaProductOptions.length > 0 && (
                    <div style={{ ...stepSectionStyle, marginBottom: 14 }}>
                      <span
                        style={{ ...stepTitleStyle, display: 'block', marginBottom: 6 }}
                      >
                        {varietyStepNumber}. {isSmoothie ? 'Sabor del smoothie' : 'Sabor / variedad'}{' '}
                        <span style={{ color: '#e11d48' }}>*</span>
                      </span>
                      {cafeteriaProductOptions.length <= 24 ? (
                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: isSmoothie
                              ? 'repeat(2, 1fr)'
                              : 'repeat(auto-fill, minmax(110px, 1fr))',
                            gap: isSmoothie ? 8 : 6,
                          }}
                        >
                          {cafeteriaProductOptions.map((opt) => {
                            const isSelected = selectedVariety === opt.value;
                            const optionAvailable = isOptionAvailable();
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                disabled={!optionAvailable}
                                onClick={() => optionAvailable && setSelectedVariety(opt.value)}
                                style={{
                                  padding: isSmoothie ? '10px 28px 10px 12px' : '6px 26px 6px 10px',
                                  borderRadius: isSmoothie ? 10 : 8,
                                  border: '2px solid',
                                  borderColor: isSelected
                                    ? isSmoothie
                                      ? '#be185d'
                                      : '#4d0012'
                                    : '#e4e4e7',
                                  background: isSelected
                                    ? isSmoothie
                                      ? '#fdf2f8'
                                      : '#fff5f7'
                                    : '#fff',
                                  fontWeight: isSelected ? 800 : 600,
                                  color: isSelected
                                    ? isSmoothie
                                      ? '#be185d'
                                      : '#4d0012'
                                    : '#333',
                                  cursor: optionAvailable ? 'pointer' : 'not-allowed',
                                  opacity: optionAvailable ? 1 : 0.46,
                                  textAlign: 'center',
                                  fontSize: isSmoothie ? 13 : 12,
                                  fontFamily: 'Inter, sans-serif',
                                  transition: 'all 0.15s ease',
                                  outline: 'none',
                                  position: 'relative',
                                  boxSizing: 'border-box',
                                  boxShadow: isSelected
                                    ? isSmoothie
                                      ? '0 2px 8px rgba(190, 24, 93, 0.22)'
                                      : '0 2px 8px rgba(77, 0, 18, 0.15)'
                                    : 'none',
                                }}
                              >
                                {opt.label}{isSelected && <Check size={13} strokeWidth={3} style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)' }} />}{!optionAvailable ? ' · Agotado' : ''}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <SelectStyles
                          placeholder="Buscá o elegí la variedad..."
                          options={cafeteriaProductOptions.filter((option) =>
                            isOptionAvailable()
                          )}
                          value={
                            selectedVariety
                              ? { value: selectedVariety, label: selectedVariety }
                              : null
                          }
                          onChange={(opt) => setSelectedVariety(opt?.value || '')}
                          styles={selectStylesFix}
                          menuPortalTarget={document.body}
                          menuPosition="fixed"
                          menuShouldScrollIntoView={false}
                        />
                      )}
                    </div>
                  )}

                  {/* Paso de canela: exclusivo del cappuccino */}
                  {isCappuccino && supportsCinnamonOption && (
                    <div style={{ ...stepSectionStyle, marginBottom: 14 }}>
                      <div style={{ ...stepTitleStyle, marginBottom: 7 }}>
                        {cinnamonStepNumber}. Preguntá si desea canela <span style={{ color: '#e11d48' }}>*</span>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                        {[
                          { value: true, label: 'Sí, agregar', tone: '#b45309', bg: '#fffbeb', border: '#fde68a' },
                          { value: false, label: 'No, sin canela', tone: '#475569', bg: '#f8fafc', border: '#e2e8f0' },
                        ].map(({ value, label, tone, bg, border }) => {
                          const selected = cinnamonChoiceMade && withCinnamon === value;
                          return (
                            <button
                              key={String(value)}
                              type="button"
                              onClick={() => { setWithCinnamon(value); setCinnamonChoiceMade(true); }}
                              style={{ minHeight: 42, borderRadius: 9, border: `2px solid ${selected ? tone : border}`, background: selected ? bg : '#fff', color: tone, fontWeight: 800, fontSize: 12.5, cursor: 'pointer', fontFamily: 'Inter, sans-serif', boxShadow: selected ? `0 2px 8px ${tone}24` : 'none', position: 'relative', boxSizing: 'border-box' }}
                            >
                              {value && <Sparkles size={14} strokeWidth={2.4} style={{ marginRight: 5, verticalAlign: -2 }} />}
                              {label}
                              {selected && <Check size={14} strokeWidth={3} style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)' }} />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Opción de Café en Frappés: Con café / Sin café */}
                  {supportsSinCafeOption && (
                    <div style={{ marginBottom: 14 }}>
                      <div
                        onClick={() => setWithCoffee((prev) => !prev)}
                        title={withCoffee ? 'Quitar shot de café' : 'Agregar shot de café'}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '9px 12px',
                          borderRadius: 10,
                          border: '1.5px solid',
                          borderColor: withCoffee ? '#4d0012' : '#fca5a5',
                          background: withCoffee ? '#fff5f7' : '#fef2f2',
                          cursor: 'pointer',
                          userSelect: 'none',
                          transition: 'all 0.15s ease',
                          boxShadow: withCoffee
                            ? '0 2px 8px rgba(77, 0, 18, 0.12)'
                            : '0 1px 2px rgba(0, 0, 0, 0.03)',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                          <div
                            style={{
                              width: 28,
                              height: 28,
                              borderRadius: 8,
                              background: withCoffee ? '#fce7ee' : '#fee2e2',
                              border: `1px solid ${withCoffee ? '#fbcfe8' : '#fca5a5'}`,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: withCoffee ? '#4d0012' : '#dc2626',
                              transition: 'all 0.15s ease',
                              flexShrink: 0,
                              fontSize: 14,
                            }}
                          >
                            {withCoffee ? '☕' : '🚫'}
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column' }}>
                            <span
                              style={{
                                fontSize: 13,
                                fontWeight: 800,
                                color: withCoffee ? '#4d0012' : '#991b1b',
                                lineHeight: 1.2,
                              }}
                            >
                              Con café
                            </span>
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 600,
                                color: withCoffee ? '#701a2d' : '#dc2626',
                                lineHeight: 1.2,
                              }}
                            >
                              {withCoffee ? 'Con shot de espresso (receta estándar)' : '🚫 Sin café (Quitar shot de espresso)'}
                            </span>
                          </div>
                        </div>

                        {/* Switch Pill Toggle */}
                        <div
                          style={{
                            width: 38,
                            height: 22,
                            borderRadius: 11,
                            background: withCoffee ? '#4d0012' : '#cbd5e1',
                            position: 'relative',
                            transition: 'background 0.18s ease',
                            flexShrink: 0,
                          }}
                        >
                          <div
                            style={{
                              width: 18,
                              height: 18,
                              borderRadius: '50%',
                              background: '#ffffff',
                              position: 'absolute',
                              top: 2,
                              left: withCoffee ? 18 : 2,
                              transition: 'left 0.18s cubic-bezier(0.16, 1, 0.3, 1)',
                              boxShadow: '0 1px 3px rgba(0, 0, 0, 0.28)',
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Extras Dinámicos (Colapsable) */}
                  {allowedCafeteriaExtras.length > 0 && (
                    <div style={{ marginBottom: 6, order: 2 }}>
                      <div
                        onClick={() => setIsExtrasExpanded((prev) => !prev)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '4px 0',
                          background: 'transparent',
                          border: 'none',
                          borderRadius: 0,
                          cursor: 'pointer',
                          userSelect: 'none',
                          transition: 'all 0.15s ease',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                          <span
                            style={{
                              fontSize: 12.5,
                              fontWeight: 700,
                              color: isExtrasExpanded || selectedExtraIds.length > 0 ? '#4d0012' : '#1e293b',
                            }}
                          >
                            Extras
                          </span>
                          {selectedExtraIds.length > 0 && (
                            <span
                              style={{
                                fontSize: 10.5,
                                fontWeight: 800,
                                color: '#fff',
                                background: '#4d0012',
                                padding: '1px 6px',
                                borderRadius: 10,
                              }}
                            >
                              {selectedExtraIds.length}
                            </span>
                          )}
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                          <span
                            style={{
                              fontSize: 11,
                              color: isExtrasExpanded || selectedExtraIds.length > 0 ? '#4d0012' : '#64748b',
                              fontWeight: 600,
                            }}
                          >
                            {isExtrasExpanded ? 'Ocultar' : 'Ver opciones'}
                          </span>
                          <ChevronDown
                            size={14}
                            strokeWidth={2.5}
                            style={{
                              color: isExtrasExpanded || selectedExtraIds.length > 0 ? '#4d0012' : '#64748b',
                              display: 'inline-block',
                              transition: 'transform 0.2s ease',
                              transform: isExtrasExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
                            }}
                          />
                        </div>
                      </div>

                      {isExtrasExpanded && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: 8 }}>
                          {allowedCafeteriaExtras.map((extra) => {
                            const extraPrice = Number(extra.price_extra || 0);
                            const isSelected = selectedExtraIds.includes(extra.id);
                            const inStock = extra.inStock;
                            return (
                              <div
                                key={extra.id}
                                onClick={() => inStock && toggleExtra(extra.id)}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  padding: '8px 12px',
                                  borderRadius: 8,
                                  border: '1.5px solid',
                                  borderColor: !inStock
                                    ? '#e5e7eb'
                                    : isSelected
                                      ? '#4d0012'
                                      : '#eee',
                                  background: !inStock
                                    ? '#f9fafb'
                                    : isSelected
                                      ? '#fff5f7'
                                      : '#fff',
                                  cursor: inStock ? 'pointer' : 'not-allowed',
                                  opacity: inStock ? 1 : 0.55,
                                  transition: 'all 0.15s ease',
                                  userSelect: 'none',
                                  fontFamily: 'Inter, sans-serif',
                                }}
                              >
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                                  <span
                                    style={{
                                      fontWeight: 600,
                                      color: inStock ? '#333' : '#6b7280',
                                      fontSize: 12.5,
                                      textDecoration: inStock ? 'none' : 'line-through',
                                    }}
                                  >
                                    {extra.name}
                                  </span>
                                  {extraPrice > 0 ? (
                                    <span
                                      style={{
                                        fontSize: 11,
                                        color: inStock ? '#888' : '#a1a1aa',
                                        fontWeight: 600,
                                        textDecoration: inStock ? 'none' : 'line-through',
                                      }}
                                    >
                                      +${extraPrice}
                                    </span>
                                  ) : (
                                    <span
                                      style={{
                                        fontSize: 11,
                                        color: inStock ? '#16a34a' : '#a1a1aa',
                                        fontWeight: 600,
                                        textDecoration: inStock ? 'none' : 'line-through',
                                      }}
                                    >
                                      Sin costo
                                    </span>
                                  )}
                                </div>

                                {/* Icono booleano tipo checkbox circular */}
                                <div
                                  style={{
                                    width: 18,
                                    height: 18,
                                    borderRadius: '50%',
                                    border: '1.5px solid',
                                    borderColor: !inStock ? '#d1d5db' : isSelected ? '#4d0012' : '#ccc',
                                    background: isSelected && inStock ? '#4d0012' : 'transparent',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    color: '#fff',
                                    transition: 'all 0.15s ease',
                                  }}
                                >
                                  {isSelected && inStock && <Check size={12} strokeWidth={3} />}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Nombre en vaso (para cafés clásicos, fríos y smoothies, no para pastelería) */}
                  {showsCupNameField && (
                    <div
                      style={{
                        order: 1,
                        marginBottom: 14,
                        ...stepSectionStyle,
                        padding: '11px 12px',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 9,
                          marginBottom: 10,
                        }}
                      >
                        <label
                          htmlFor={`cup-name-${id}`}
                          style={{ display: 'flex', alignItems: 'center', cursor: requiresCupName ? 'text' : 'default' }}
                        >
                          <span>
                            <span style={stepTitleStyle}>
                              {cupNameStepNumber}. Nombre en el vaso :)
                            </span>
                          </span>
                        </label>
                        <button
                          type="button"
                          aria-pressed={requiresCupName}
                          aria-label={requiresCupName ? 'Desactivar nombre en el vaso' : 'Activar nombre en el vaso'}
                          title={requiresCupName ? 'Nombre en el vaso activado' : 'Nombre en el vaso desactivado'}
                          onClick={() => {
                            setRequiresCupName((current) => {
                              const next = !current;
                              if (!next) setVasoName('');
                              return next;
                            });
                          }}
                          style={{
                            width: 29,
                            height: 17,
                            padding: 2,
                            border: 'none',
                            borderRadius: 999,
                            background: requiresCupName ? '#94a3b8' : '#e4e4e7',
                            cursor: 'pointer',
                            flexShrink: 0,
                            transition: 'background 0.18s ease',
                          }}
                        >
                          <span
                            style={{
                              display: 'block',
                              width: 13,
                              height: 13,
                              borderRadius: '50%',
                              background: '#ffffff',
                              boxShadow: '0 1px 1px rgba(0,0,0,0.12)',
                              transform: requiresCupName ? 'translateX(12px)' : 'translateX(0)',
                              transition: 'transform 0.18s ease',
                            }}
                          />
                        </button>
                      </div>
                      <input
                        id={`cup-name-${id}`}
                        type="text"
                        placeholder="Ej: Juan, Sofi..."
                        value={vasoName}
                        onChange={(e) => setVasoName(formatCupName(e.target.value))}
                        disabled={!requiresCupName}
                        required={requiresCupName}
                        style={{
                          width: '100%',
                          height: 40,
                          padding: '0 11px',
                          borderRadius: 9,
                          border: '1.5px solid #cbd5e1',
                          background: requiresCupName ? '#fff' : '#f5f5f5',
                          color: requiresCupName ? '#1f2937' : '#a1a1aa',
                          opacity: requiresCupName ? 1 : 0.7,
                          fontSize: 14,
                          fontWeight: 600,
                          outline: 'none',
                          boxSizing: 'border-box',
                          fontFamily: 'Inter, sans-serif',
                          transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
                        }}
                        onFocus={(e) => {
                          e.currentTarget.style.borderColor = '#64748b';
                          e.currentTarget.style.boxShadow = '0 0 0 3px rgba(100, 116, 139, 0.12)';
                        }}
                        onBlur={(e) => {
                          e.currentTarget.style.borderColor = '#cbd5e1';
                          e.currentTarget.style.boxShadow = 'none';
                        }}
                      />
                    </div>
                  )}

                  {/* Campo de Aclaración con Checkbox */}
                  <div
                    style={{
                      order: 3,
                      marginTop: 6,
                      paddingTop: 10,
                      borderTop: '1px solid #f1f5f9',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        cursor: 'pointer',
                        userSelect: 'none',
                      }}
                      onClick={() => {
                        const next = !hasNote;
                        setHasNote(next);
                        if (!next) setNoteText('');
                      }}
                    >
                      <span
                        style={{
                          fontSize: 12.5,
                          fontWeight: 700,
                          color: hasNote ? '#4d0012' : '#1e293b',
                        }}
                      >
                        Aclaración
                      </span>
                      <input
                        type="checkbox"
                        checked={hasNote}
                        onChange={(e) => {
                          setHasNote(e.target.checked);
                          if (!e.target.checked) setNoteText('');
                        }}
                        onClick={(e) => e.stopPropagation()}
                        style={{
                          accentColor: '#4d0012',
                          cursor: 'pointer',
                          width: 16,
                          height: 16,
                        }}
                      />
                    </div>

                    {hasNote && (
                      <input
                        type="text"
                        placeholder="Ej: tibio, sin tapa, poco hielo..."
                        value={noteText}
                        onChange={(e) => setNoteText(e.target.value)}
                        autoFocus
                        style={{
                          width: '100%',
                          height: 36,
                          marginTop: 8,
                          padding: '6px 12px',
                          borderRadius: 8,
                          border: '1.5px solid #4d0012',
                          fontSize: 13,
                          outline: 'none',
                          boxSizing: 'border-box',
                          fontFamily: 'Inter, sans-serif',
                        }}
                      />
                    )}
                  </div>
                  </div>
                </div>

                {/* Botón Submit Cafetería */}
                <div
                  style={{
                    padding: '8px 14px',
                    background: '#fafafa',
                    borderTop: '1px solid #eee',
                  }}
                >
                  <button
                    type="submit"
                    disabled={!isCafeteriaValid}
                    style={{
                      width: '100%',
                      height: 54,
                      padding: '8px 12px',
                      borderRadius: 9,
                      background: isCafeteriaValid
                        ? '#4d0012'
                        : hasCafeteriaPrompt
                          ? '#fff7f8'
                          : '#d4d4d8',
                      color: isCafeteriaValid ? '#fff' : hasCafeteriaPrompt ? '#7f1022' : '#71717a',
                      border: hasCafeteriaPrompt ? '2px solid #e6a3ad' : 'none',
                      fontWeight: 800,
                      fontSize: 14.5,
                      cursor: isCafeteriaValid ? 'pointer' : 'not-allowed',
                      textAlign: 'center',
                      fontFamily: 'Inter, sans-serif',
                      transition: 'all 0.15s ease',
                      animation: hasCafeteriaPrompt
                        ? 'cafeteriaPromptBorder 1.25s ease-in-out infinite'
                        : 'none',
                    }}
                  >
                    {isOutOfCupStock
                      ? 'Sin stock de vasos disponibles'
                      : !isTemperatureChosen
                        ? 'Preguntá si la bebida es caliente o fría'
                      : !isSizeValid
                        ? 'Preguntá el tamaño del vaso'
                      : !isVarietyValid
                        ? isSmoothie
                          ? 'Preguntá el sabor del smoothie'
                          : 'Preguntá el sabor / variedad'
                      : !isCinnamonChoiceValid
                        ? 'Preguntá si desea canela'
                      : !isCupNameValid
                        ? 'Preguntá al cliente su nombre'
                      : `Agregar al pedido ($${totalPrice.toLocaleString('es-AR')})`}
                  </button>
                </div>
              </WindowProductStyled>
            </>,
            document.body
          )}
        {renderStockPanel()}
      </>
    );
  }

  return (
    <>
      {!shouldOpenModal ? (
        <CardProductStyled
          $accent={ACCENTS[category]}
          onClick={() => productAvailable && dispatch(addToCart({ name, price, id, category }))}
          style={{ position: 'relative', opacity: productAvailable ? 1 : 0.62 }}
          $isElectron={isElectron}
        >
          <div className="left">
            <span className="name">{isFrappe && !/frapp[eé]/i.test(name) ? `Frappe ${name?.trim()}` : name?.trim()}</span>
            {temperatureBadge}
          </div>
        </CardProductStyled>
      ) : (
        <CardProductStyled
          $accent={ACCENTS[category]}
          onClick={() => productAvailable && openModal()}
          style={{ position: 'relative', opacity: productAvailable ? 1 : 0.62 }}
          $isElectron={isElectron}
        >
          <div className="left">
            <span className="name">{isFrappe && !/frapp[eé]/i.test(name) ? `Frappe ${name?.trim()}` : name?.trim()}</span>
            {temperatureBadge}
          </div>
        </CardProductStyled>
      )}

      {open &&
        createPortal(
          <>
            <Background onClick={closeModal} />
            <WindowProductStyled onSubmit={handleSubmit(onSubmit)} $isHelado={!isSingleFlavorSelect}>
              {isSingleFlavorSelect ? (
                <>
                  <Header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flex: '1 1 auto' }}>
                      <a
                        style={{
                          fontSize: 17,
                          fontWeight: 800,
                          color: '#1e1e2d',
                          letterSpacing: '-0.02em',
                          lineHeight: 1.15,
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          wordBreak: 'break-word',
                        }}
                      >
                        {name}
                      </a>
                      {totalAddedInModal > 0 ? (
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 700,
                            background: '#fff0f3',
                            color: '#4d0012',
                            padding: '3px 8px',
                            borderRadius: 8,
                            border: '1px solid rgba(77, 0, 18, 0.15)',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {totalAddedInModal} {totalAddedInModal === 1 ? 'agregado' : 'agregados'}
                        </span>
                      ) : (
                        <Subtitle>Elegí los sabores</Subtitle>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={closeModal}
                      style={{
                        background: '#f1f5f9',
                        color: '#64748b',
                        border: 'none',
                        borderRadius: 8,
                        width: 28,
                        height: 28,
                        fontSize: 13,
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        transition: 'all 0.15s ease',
                        flexShrink: 0,
                      }}
                      title="Cerrar ventana"
                    >
                      <X size={15} strokeWidth={2.5} />
                    </button>
                  </Header>

                  <BodyScroll>
                    {loadingSabores && !hasFlavors ? (
                      <p style={{ textAlign: 'center', margin: '20px 0', opacity: 0.6 }}>
                        Cargando sabores...
                      </p>
                    ) : (
                      <OptionsGrid $twoCols={getOptions().length > 4}>
                        {getOptions().map((opt) => {
                          const label = typeof opt === 'string' ? opt : opt.label;
                          const count = flavorCounts[label] || 0;
                          const optionAvailable = isOptionAvailable();

                          return (
                            <OptionBtn
                              type="button"
                              key={label}
                              $isSelected={count > 0}
                              disabled={!optionAvailable}
                              onClick={() => optionAvailable && handleFlavorClick(label)}
                              style={{ opacity: optionAvailable ? 1 : 0.42, cursor: optionAvailable ? 'pointer' : 'not-allowed' }}
                            >
                              <span className="label-text">{label}{!optionAvailable ? ' · Agotado' : ''}</span>
                              <div className="btn-actions">
                                {count > 0 ? (
                                  <>
                                    <button
                                      type="button"
                                      className="minus-btn"
                                      onClick={(e) => handleFlavorDecrement(e, label)}
                                      title={`Quitar 1 ${label}`}
                                    >
                                      <Minus size={11} strokeWidth={2.5} />
                                    </button>
                                    <span className="count-badge active" title="Sumar otro">
                                      {count}
                                    </span>
                                  </>
                                ) : (
                                  <span className="count-badge empty">
                                    <Plus size={11} strokeWidth={2.5} />
                                  </span>
                                )}
                              </div>
                            </OptionBtn>
                          );
                        })}
                      </OptionsGrid>
                    )}
                  </BodyScroll>

                  {totalAddedInModal > 0 && (
                    <FooterSticky>
                      <BotonAgregar type="button" onClick={closeModal}>
                        Agregar al pedido ({totalAddedInModal})
                      </BotonAgregar>
                    </FooterSticky>
                  )}
                </>
              ) : (
                <>
                  <Title style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flex: '1 1 auto' }}>
                      <a
                        style={{
                          fontSize: 16,
                          fontWeight: 800,
                          color: '#1e1e2d',
                          letterSpacing: '-0.02em',
                          lineHeight: 1.15,
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          wordBreak: 'break-word',
                        }}
                      >
                        {name}
                      </a>
                      {category === 'Helado' && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                          {/* Círculos indicadores */}
                          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                            {Array.from({ length: maxSabores }).map((_, idx) => {
                              const isSlotActive = idx < fields.length;
                              const val = watchedSabores?.[idx];
                              const hasSelectedValue = Boolean(
                                typeof val === 'string'
                                  ? val.trim()
                                  : val?.value || val?.label
                              );
                              return (
                                <div
                                  key={idx}
                                  title={`Sabor ${idx + 1} de ${maxSabores}`}
                                  style={{
                                    width: 12,
                                    height: 12,
                                    borderRadius: '50%',
                                    background: hasSelectedValue
                                      ? '#4d0012'
                                      : isSlotActive
                                        ? '#fff5f7'
                                        : '#f1f5f9',
                                    border: isSlotActive ? '2px solid #4d0012' : '2px solid #cbd5e1',
                                    transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                                    boxShadow: hasSelectedValue
                                      ? '0 0 0 2px rgba(77, 0, 18, 0.2)'
                                      : 'none',
                                  }}
                                />
                              );
                            })}
                          </div>

                          {/* Contenedor de botones - y + justo al lado de los círculos */}
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 3,
                              background: '#f8fafc',
                              padding: '2px 4px',
                              borderRadius: 8,
                              border: '1.5px solid #e2e8f0',
                            }}
                            title={`Atajos de teclado: 1 a ${maxSabores} para elegir la cantidad de sabores`}
                          >
                            <button
                              type="button"
                              disabled={fields.length <= 1}
                              onClick={() => {
                                if (fields.length > 1) {
                                  remove(fields.length - 1);
                                }
                              }}
                              style={{
                                width: 24,
                                height: 24,
                                borderRadius: 6,
                                border: '1px solid #e2e8f0',
                                background: fields.length <= 1 ? '#f1f5f9' : '#fff',
                                color: fields.length <= 1 ? '#94a3b8' : '#4d0012',
                                fontWeight: 800,
                                fontSize: 14,
                                cursor: fields.length <= 1 ? 'not-allowed' : 'pointer',
                                opacity: fields.length <= 1 ? 0.45 : 1,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                boxShadow: fields.length <= 1 ? 'none' : '0 1px 2px rgba(0,0,0,0.05)',
                                transition: 'all 0.15s ease',
                              }}
                              title="Quitar un sabor"
                            >
                              <Minus size={13} strokeWidth={2.5} />
                            </button>

                            <button
                              type="button"
                              disabled={fields.length >= maxSabores}
                              onClick={addSabor}
                              style={{
                                width: 24,
                                height: 24,
                                borderRadius: 6,
                                border: '1px solid #e2e8f0',
                                background: fields.length >= maxSabores ? '#f1f5f9' : '#fff',
                                color: fields.length >= maxSabores ? '#94a3b8' : '#4d0012',
                                fontWeight: 800,
                                fontSize: 14,
                                cursor: fields.length >= maxSabores ? 'not-allowed' : 'pointer',
                                opacity: fields.length >= maxSabores ? 0.45 : 1,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                boxShadow: fields.length >= maxSabores ? 'none' : '0 1px 2px rgba(0,0,0,0.05)',
                                transition: 'all 0.15s ease',
                              }}
                              title="Agregar otro sabor"
                            >
                              <Plus size={13} strokeWidth={2.5} />
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowFlavorShortcutInfo((visible) => !visible)}
                            onMouseEnter={() => setIsFlavorShortcutInfoHovered(true)}
                            onMouseLeave={() => setIsFlavorShortcutInfoHovered(false)}
                            aria-label="Ver atajos de sabores"
                            aria-expanded={showFlavorShortcutInfo || isFlavorShortcutInfoHovered}
                            title="Atajos de sabores"
                            style={{
                              width: 25,
                              height: 25,
                              padding: 0,
                              borderRadius: '50%',
                              border: '1px solid #cbd5e1',
                              background: showFlavorShortcutInfo || isFlavorShortcutInfoHovered ? '#fff1f3' : '#ffffff',
                              color: showFlavorShortcutInfo || isFlavorShortcutInfoHovered ? '#8f0021' : '#64748b',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                              transition: 'all 0.15s ease',
                            }}
                          >
                            <Info size={14} strokeWidth={2.5} />
                          </button>
                        </div>
                      )}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                      <button
                        type="button"
                        onClick={closeModal}
                        style={{
                          background: '#f1f5f9',
                          color: '#64748b',
                          border: 'none',
                          borderRadius: 8,
                          width: 28,
                          height: 28,
                          fontSize: 13,
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          transition: 'all 0.15s ease',
                          flexShrink: 0,
                        }}
                        title="Cerrar ventana"
                      >
                        <X size={15} strokeWidth={2.5} />
                      </button>
                    </div>
                    {(showFlavorShortcutInfo || isFlavorShortcutInfoHovered) && category === 'Helado' && (
                      <div
                        role="status"
                        style={{
                          position: 'absolute',
                          top: 'calc(100% + 6px)',
                          right: 12,
                          zIndex: 8,
                          width: 224,
                          padding: '9px 10px',
                          borderRadius: 10,
                          background: '#3e000e',
                          color: '#ffffff',
                          boxShadow: '0 8px 20px rgba(15,23,42,.2)',
                          fontSize: 11.5,
                          fontWeight: 650,
                          lineHeight: 1.38,
                        }}
                      >
                        Atajos: presioná del <strong>1</strong> al <strong>{maxSabores}</strong> para elegir la cantidad de sabores. Funciona incluso dentro del selector.
                      </div>
                    )}
                  </Title>
                  <BodyScroll>
                    {loadingSabores && !hasFlavors ? (
                      <p style={{ textAlign: 'center', margin: '20px 0', opacity: 0.6 }}>
                        Cargando sabores...
                      </p>
                    ) : (
                      fields.map((field, idx) => (
                        <Field key={field.id}>
                          <LabelRow>
                            <span>Sabor {idx + 1}</span>
                            {idx > 0 && (
                              <RemoveLink type="button" onClick={() => remove(idx)}>
                                Quitar sabor {idx + 1}
                              </RemoveLink>
                            )}
                          </LabelRow>

                          <Controller
                            control={control}
                            name={`sabores.${idx}`}
                            render={({ field }) => (
                              <SelectStyles
                                placeholder="Elegí el sabor"
                                options={getOptions()}
                                value={
                                  typeof field.value === 'string'
                                    ? { value: field.value, label: field.value }
                                    : field.value?.label
                                      ? field.value
                                      : field.value?.value
                                        ? { value: field.value.value, label: field.value.value }
                                        : null
                                }
                                onChange={(option) => field.onChange(option)}
                                styles={flavorSelectStyles}
                                menuPortalTarget={document.body}
                                menuPosition="fixed"
                                menuShouldScrollIntoView={false}
                              />
                            )}
                          />
                        </Field>
                      ))
                    )}

                    {/* Campo de Nota / Aclaración para armar el pedido con boolean toggle */}
                    <ContentAclaracion style={{ marginTop: 12 }}>
                      <LabelRow
                        style={{ margin: 0, cursor: 'pointer', userSelect: 'none' }}
                        onClick={() => {
                          const next = !hasNote;
                          setHasNote(next);
                          if (!next) setNoteText('');
                        }}
                      >
                        <span
                          style={{
                            fontSize: 13,
                            fontWeight: 700,
                            color: hasNote ? '#4d0012' : '#334155',
                          }}
                        >
                          Aclaración
                        </span>
                        <input
                          type="checkbox"
                          checked={hasNote}
                          onChange={(e) => {
                            setHasNote(e.target.checked);
                            if (!e.target.checked) setNoteText('');
                          }}
                          onClick={(e) => e.stopPropagation()}
                          style={{
                            accentColor: '#4d0012',
                            cursor: 'pointer',
                            width: 16,
                            height: 16,
                          }}
                        />
                      </LabelRow>

                      {hasNote && (
                        <InputDetalle
                          type="text"
                          placeholder="Ej: mitad chocolate, poco dulce..."
                          maxLength={120}
                          value={noteText}
                          onChange={(e) => setNoteText(e.target.value)}
                          autoFocus
                          style={{
                            marginTop: 8,
                            padding: '10px 12px',
                            borderRadius: 10,
                            border: '1.5px solid #4d0012',
                            fontSize: 13,
                            outline: 'none',
                            boxSizing: 'border-box',
                            fontFamily: 'Inter, sans-serif',
                            background: '#fff',
                          }}
                        />
                      )}
                    </ContentAclaracion>
                  </BodyScroll>

                  <FooterSticky>
                    <BotonAgregar
                      type="submit"
                      disabled={loadingSabores}
                      $isOmitir={isOmitirHeladoHovered}
                      onMouseEnter={() => setIsHoveredSubmit(true)}
                      onMouseLeave={() => setIsHoveredSubmit(false)}
                    >
                      {isOmitirHeladoHovered ? 'Omitir sabores y agregar' : 'Agregar al pedido'}
                    </BotonAgregar>
                  </FooterSticky>
                </>
              )}
            </WindowProductStyled>
          </>,
          document.body
        )}
      {renderStockPanel()}
    </>
  );
}
