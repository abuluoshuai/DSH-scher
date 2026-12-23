/**
 * dsh-color-style — ten reading colour schemes for the DeepSeek Harness web UI,
 * lifted from the Tinta Markdown reader (Paper, Sakura, Arctic, Meadow, Dusk,
 * Midnight, Dracula, Forest, Ember, Abyss).
 *
 * A palette splits into two token groups:
 *
 * - Surfaces (backgrounds, borders, scrollbar, fills) — ALWAYS follow the
 *   palette, everywhere: the window canvas, the sidebar, the composer, menus
 *   and panels. They go through ctx.theme.overrideTokens as one layer plus a
 *   stylesheet fallback on html/body/#root, so every background matches the
 *   central conversation area by default.
 * - Ink (text, icons, brand accents, syntax colours) — the conversation
 *   column always carries the full set (re-declared on
 *   [data-conversation-content]); everywhere else ink follows only when its
 *   scope switch is on:
 *     - "Brand lockup": re-declares the set on the sidebar brand row
 *       ([class*="_logoRow"]) and pins the subtree ink, so the whale mark and
 *       the wordmark (both currentColor) follow the palette.
 *     - "Rest of the interface": folds the ink set through
 *       ctx.theme.overrideTokens as a second layer AND pins the ink on the
 *       host-painted sidebar/composer rows, whose own stylesheets paint
 *       explicit colours that inheritance cannot reach.
 *
 * With both switches off the look is: palette surfaces everywhere, stock ink
 * outside the conversation, palette ink inside it.
 *
 * No overlay elements anywhere. The selected scheme owns the Appearance
 * light/dark mode (sticky, bounded reassert). Selection and scope switches
 * persist in localStorage with a cookie mirror; a leftover selection from the
 * predecessor bundle migrates once.
 */
window.__ModuleLoader__.load({
  id: 'dsh-color-style',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const LAYER_SOURCE = 'dsh-color-style';
    const STORAGE_KEY = 'dsh.color-style.active';
    const LEGACY_STORAGE_KEY = 'dsh.tinta-themes.active';
    const LOCALE_NS = 'settings.color-style';
    const STYLE_NODE_ID = 'dsh-color-style-sheet';
    const STATUS_NODE_ID = 'dsh-color-style-status';
    const STATUS_COLORS_KEY = 'dsh.color-style.status.colors';
    const STATUS_UNREAD_KEY = 'dsh.color-style.status.unread';
    const STATUS_ALPHA_KEY = 'dsh.color-style.status.alpha';
    const STATUS_SPEED_KEY = 'dsh.color-style.status.speed';
    const STATUS_STATE_ATTR = 'data-dcs-state';
    const USER_MESSAGE_COLORS_KEY = 'dsh.color-style.userMessages.v1';
    const USER_MESSAGE_STYLE_NODE_ID = 'dsh-color-style-user-messages';
    const DEFAULT_STATUS_COLORS = {
      working: '#f5c542',
      completed: '#4ade80',
      attention: '#fb923c',
      error: '#ef4444',
    };
    const UI_STYLE_NODE_ID = 'dsh-color-style-ui';
    const CHROME_LAYER_SOURCE = 'dsh-color-style/chrome';
    const BRAND_SCOPE_KEY = 'dsh.color-style.scope.brand';
    const CHROME_SCOPE_KEY = 'dsh.color-style.scope.chrome';

    /* ------------------------------------------------------------------ */
    /* colour helpers                                                      */
    /* ------------------------------------------------------------------ */

    /** Read `#rgb` or `#rrggbb` into an `[r, g, b]` triple. */
    function toRgb(hex) {
      const raw = String(hex).replace('#', '');
      const full =
        raw.length === 3
          ? raw.charAt(0) + raw.charAt(0) + raw.charAt(1) + raw.charAt(1) + raw.charAt(2) + raw.charAt(2)
          : raw;
      return [
        parseInt(full.slice(0, 2), 16),
        parseInt(full.slice(2, 4), 16),
        parseInt(full.slice(4, 6), 16),
      ];
    }

    /** Clamp one channel and format it as two hex digits. */
    function channel(value) {
      const n = Math.max(0, Math.min(255, Math.round(value)));
      return n.toString(16).padStart(2, '0');
    }

    /** Compose a colour from channels. */
    function toHex(r, g, b) {
      return '#' + channel(r) + channel(g) + channel(b);
    }

    /** Mix `ratio` of `b` into `a`. */
    function mix(a, b, ratio) {
      const first = toRgb(a);
      const second = toRgb(b);
      return toHex(
        first[0] + (second[0] - first[0]) * ratio,
        first[1] + (second[1] - first[1]) * ratio,
        first[2] + (second[2] - first[2]) * ratio,
      );
    }

    /** Append an 8-bit alpha channel to a hex colour. */
    function alpha(hex, value) {
      return hex + channel(Math.max(0, Math.min(1, value)) * 255);
    }

    /** Relative luminance of a hex colour. */
    function luminance(hex) {
      const channels = toRgb(hex).map((value) => {
        const c = value / 255;
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
    }

    /** Readable ink for a filled surface. */
    function inkOn(hex) {
      return luminance(hex) > 0.42 ? '#141418' : '#ffffff';
    }

    /* ------------------------------------------------------------------ */
    /* palettes — the Markdown reader's ten schemes, verbatim hex values   */
    /* ------------------------------------------------------------------ */

    const PALETTES = [
      {
        id: 'paper',
        scheme: 'light',
        bg: '#F5F1E8',
        text: '#3D3329',
        heading: '#2A1F16',
        link: '#B85A3C',
        accent: '#B85A3C',
        codeBg: '#EDE6DA', code: '#6B5344',
        border: '#C4B8A8',
        keyword: '#8B4513',
        string: '#3E7D5A',
        comment: '#9A8F80',
        number: '#B8860B',
        fn: '#3B5BA5',
        type: '#8A63A8',
        control: '#7D4CA0',
      },
      {
        id: 'sakura',
        scheme: 'light',
        bg: '#FDF8F8',
        text: '#404040',
        heading: '#C44569',
        link: '#D25980',
        accent: '#C44569',
        codeBg: '#F8ECF0', code: '#8B5570',
        border: '#E8B4C0',
        keyword: '#C44569',
        string: '#4E9B6F',
        comment: '#A8969C',
        number: '#D25980',
        fn: '#6455B8',
        type: '#8B5570',
        control: '#9D5BC8',
      },
      {
        id: 'arctic',
        scheme: 'light',
        bg: '#F7FAFC',
        text: '#2D3748',
        heading: '#1A365D',
        link: '#2B6CB0',
        accent: '#2B6CB0',
        codeBg: '#EBF8FF', code: '#285E61',
        border: '#A0C4E8',
        keyword: '#2B6CB0',
        string: '#38795B',
        comment: '#8295A8',
        number: '#C05621',
        fn: '#2C7A7B',
        type: '#6B5B95',
        control: '#805AD5',
      },
      {
        id: 'meadow',
        scheme: 'light',
        bg: '#F7FAF7',
        text: '#1A2F1A',
        heading: '#1C4532',
        link: '#2F855A',
        accent: '#2F855A',
        codeBg: '#E6FFED', code: '#4A5568',
        border: '#9AE6B4',
        keyword: '#2F6B4F',
        string: '#A0742C',
        comment: '#7E8B7E',
        number: '#C05621',
        fn: '#38A169',
        type: '#6B5B95',
        control: '#7D5BA6',
      },
      {
        id: 'dusk',
        scheme: 'light',
        bg: '#FFFBF5',
        text: '#553C10',
        heading: '#9C4221',
        link: '#A66A12',
        accent: '#A66A12',
        codeBg: '#FEF5E7', code: '#5F5030',
        border: '#E8C48D',
        keyword: '#9C4221',
        string: '#4E8A5A',
        comment: '#9C8D77',
        number: '#A66A12',
        fn: '#5B5EA6',
        type: '#8B4513',
        control: '#8A4E9E',
      },
      {
        id: 'midnight',
        scheme: 'dark',
        bg: '#0D1B2A',
        text: '#E0E1DD',
        heading: '#F0F4F8',
        link: '#38C6E4',
        accent: '#38C6E4',
        codeBg: '#1B263B', code: '#90E0EF',
        border: '#415A77',
        keyword: '#38C6E4',
        string: '#9ADBA4',
        comment: '#6C7A89',
        number: '#F2CE6B',
        fn: '#90E0EF',
        type: '#C9A6DE',
        control: '#D793CF',
      },
      {
        id: 'dracula',
        scheme: 'dark',
        bg: '#282A36',
        text: '#F8F8F2',
        heading: '#FF79C6',
        link: '#8BE9FD',
        accent: '#BD93F9',
        codeBg: '#21222C', code: '#50FA7B',
        border: '#6272A4',
        keyword: '#FF79C6',
        string: '#F1FA8C',
        comment: '#6272A4',
        number: '#BD93F9',
        fn: '#50FA7B',
        type: '#8BE9FD',
        control: '#BD93F9',
      },
      {
        id: 'forest',
        scheme: 'dark',
        bg: '#0D1512',
        text: '#B8C5B2',
        heading: '#9AE6B4',
        link: '#68D391',
        accent: '#68D391',
        codeBg: '#1A2A23', code: '#81E6D9',
        border: '#4A6E5A',
        keyword: '#9AE6B4',
        string: '#D9CB7E',
        comment: '#5F7A6A',
        number: '#E8A85C',
        fn: '#68D391',
        type: '#81E6D9',
        control: '#C99BE8',
      },
      {
        id: 'ember',
        scheme: 'dark',
        bg: '#1A1614',
        text: '#D4C5B9',
        heading: '#F6AD55',
        link: '#F1975A',
        accent: '#F1975A',
        codeBg: '#252019', code: '#FC8181',
        border: '#5C4A3A',
        keyword: '#F6AD55',
        string: '#A8C98A',
        comment: '#6B5B4F',
        number: '#D9A662',
        fn: '#ED8936',
        type: '#C9A0C9',
        control: '#E08BB0',
      },
      {
        id: 'abyss',
        scheme: 'dark',
        bg: '#000000',
        text: '#EDEDED',
        heading: '#2EE6CF',
        link: '#FF4DD8',
        accent: '#2EE6CF',
        codeBg: '#0F0F0F', code: '#B8F53C',
        border: '#333333',
        keyword: '#FF4DD8',
        string: '#B8F53C',
        comment: '#5C6660',
        number: '#FF8A3D',
        fn: '#2EE6CF',
        type: '#F5E663',
        control: '#C77DFF',
      },
    ];

    /* Palette hex values are stored lower case once, instead of at every use site. */
    for (const palette of PALETTES) {
      for (const key of Object.keys(palette)) {
        const value = palette[key];
        if (typeof value === 'string' && value.charAt(0) === '#') palette[key] = value.toLowerCase();
      }
    }

    /** Palette lookup by id. */
    function paletteById(id) {
      for (const palette of PALETTES) if (palette.id === id) return palette;
      return null;
    }

    /* Settings page layout: two columns, light schemes on the left and their
       dark counterparts on the right, paired by accent hue family
       (warm, rose, blue, green, and the two extremes). */
    const PAIR_ORDER = [
      ['paper', 'ember'],
      ['sakura', 'dracula'],
      ['arctic', 'midnight'],
      ['meadow', 'forest'],
      ['dusk', 'abyss'],
    ];

    /** The ten palettes in display order: each light one followed by its dark counterpart. */
    function orderedPalettes() {
      const ordered = [];
      for (const pair of PAIR_ORDER) {
        for (const id of pair) {
          const palette = paletteById(id);
          if (palette !== null) ordered.push(palette);
        }
      }
      return ordered;
    }

    const SUCCESS = '#22c55e';
    const WARNING = '#f59e0b';
    const DANGER = '#ef4444';

    /* ------------------------------------------------------------------ */
    /* token layer                                                         */
    /* ------------------------------------------------------------------ */

    /**
     * Derive the design-system token values for one palette. Every value is
     * published for both color schemes, so the layer survives Appearance
     * switches without going illegible.
     * @param palette - scheme data.
     * @returns token name to CSS value.
     */
    function deriveTokens(palette) {
      const dark = palette.scheme === 'dark';
      const bg = palette.bg;
      const fg = palette.text;
      const accent = palette.accent;
      const codeBg = palette.codeBg;

      /* raised surfaces */
      const layer1 = dark ? mix(bg, '#ffffff', 0.06) : mix(bg, '#ffffff', 0.55);
      const layer2 = dark ? mix(bg, '#ffffff', 0.1) : mix(bg, '#ffffff', 0.72);
      const layer3 = dark ? mix(bg, '#ffffff', 0.14) : mix(bg, '#ffffff', 0.88);
      const modulePlatform = dark ? mix(bg, '#ffffff', 0.08) : mix(bg, fg, 0.05);
      const multiSelect = dark ? mix(bg, '#ffffff', 0.06) : mix(bg, fg, 0.06);
      const overlay = dark ? mix(bg, '#ffffff', 0.16) : mix(bg, fg, 0.07);
      const documentPreview = dark ? mix(bg, '#ffffff', 0.05) : mix(bg, fg, 0.06);

      /* sidebar and selector surfaces */
      const sidebar = dark ? mix(bg, '#ffffff', 0.03) : mix(bg, fg, 0.035);
      const sidebarActive = dark ? mix(bg, '#ffffff', 0.1) : mix(bg, fg, 0.075);
      const sidebarHover = dark ? mix(bg, '#ffffff', 0.06) : mix(bg, fg, 0.05);
      const sidebarAccent = mix(bg, accent, dark ? 0.16 : 0.14);
      const selector = dark ? mix(bg, '#ffffff', 0.08) : mix(bg, fg, 0.06);
      const inputMajor = dark ? mix(bg, '#ffffff', 0.08) : mix(bg, '#ffffff', 0.6);
      const loginInput = dark ? mix(bg, '#ffffff', 0.05) : mix(bg, fg, 0.03);
      const tip = dark ? mix(bg, '#ffffff', 0.06) : mix(bg, fg, 0.05);
      const bubble = mix(bg, accent, dark ? 0.12 : 0.1);
      const bubbleHighlight = mix(bg, accent, dark ? 0.2 : 0.18);

      /* menu material keeps its translucency — an opaque fill here would sit
         over every dropdown and detach it from the window */
      const menuFill = dark ? alpha(mix(bg, '#ffffff', 0.12), 0.55) : alpha(mix(bg, '#ffffff', 0.62), 0.62);
      const menuGroupHeader = dark
        ? alpha(mix(bg, '#ffffff', 0.14), 0.94)
        : alpha(mix(bg, '#ffffff', 0.85), 0.94);

      /* ink */
      const labelSecondary = mix(fg, bg, dark ? 0.2 : 0.24);
      const labelTertiary = mix(fg, bg, dark ? 0.4 : 0.42);
      const labelCaption = mix(fg, bg, dark ? 0.66 : 0.58);
      const labelDimmed = mix(fg, bg, dark ? 0.8 : 0.82);
      const labelPrimaryDimmed = mix(fg, bg, dark ? 0.1 : 0.12);
      const labelBluish = mix(fg, accent, dark ? 0.3 : 0.35);
      const labelPreview = mix(fg, bg, dark ? 0.28 : 0.32);

      /* borders and washes */
      const border1 = alpha(dark ? '#ffffff' : fg, dark ? 0.08 : 0.06);
      const border2 = alpha(dark ? '#ffffff' : fg, dark ? 0.12 : 0.12);
      const border3 = alpha(dark ? '#ffffff' : fg, dark ? 0.18 : 0.16);
      const border4 = alpha(dark ? '#ffffff' : fg, dark ? 0.22 : 0.2);
      const washHover = alpha(dark ? '#ffffff' : fg, dark ? 0.08 : 0.05);
      const washActive = alpha(dark ? '#ffffff' : fg, dark ? 0.14 : 0.09);
      const washAccent = alpha(accent, dark ? 0.22 : 0.12);
      const washSolid = dark ? mix(bg, '#ffffff', 0.09) : mix(bg, fg, 0.05);

      /* controls */
      const elevated = layer2;
      const floating = dark ? mix(bg, '#ffffff', 0.1) : layer2;
      const floatingHover = dark ? mix(bg, '#ffffff', 0.14) : mix(bg, fg, 0.06);
      const ghostFill = dark ? mix(bg, '#ffffff', 0.12) : mix(bg, fg, 0.09);
      const ghostHover = dark ? mix(bg, '#ffffff', 0.16) : mix(bg, fg, 0.13);
      const ghostBorder = dark ? mix('#ffffff', bg, 0.55) : mix(fg, bg, 0.42);
      const contrast = dark ? mix('#ffffff', bg, 0.1) : mix(fg, bg, 0.06);
      const primaryHover = mix(accent, '#ffffff', 0.14);
      const primaryDimmed = mix(bg, accent, dark ? 0.22 : 0.14);

      /* status surfaces */
      const successTertiary = mix(bg, SUCCESS, dark ? 0.16 : 0.14);
      const warnTertiary = mix(bg, WARNING, dark ? 0.18 : 0.16);
      const businessTertiary = mix(bg, accent, dark ? 0.2 : 0.14);
      const idlePrimary = mix(fg, bg, dark ? 0.62 : 0.72);

      /* markdown */
      const codeBanner = mix(codeBg, fg, 0.05);
      /* the inline chip sits on the codeBackground, exactly like the reader */
      const inlineCode = codeBg;
      const segmentUnselected = dark ? mix(bg, '#ffffff', 0.06) : mix(bg, fg, 0.05);
      const citation = dark ? mix(bg, '#ffffff', 0.1) : mix(bg, fg, 0.08);
      const markdownTag = dark ? mix(bg, '#ffffff', 0.08) : mix(bg, fg, 0.07);
      const markdownPlaceholder = dark ? mix(bg, '#ffffff', 0.08) : mix(bg, fg, 0.06);

      /* scrollbar, toast, tooltip */
      const scrollBar = alpha(dark ? '#ffffff' : fg, dark ? 0.15 : 0.13);
      const scrollBar2 = alpha(dark ? '#ffffff' : fg, dark ? 0.17 : 0.13);
      const scrollHover = alpha(dark ? '#ffffff' : fg, dark ? 0.24 : 0.22);
      const scrollHover2 = alpha(dark ? '#ffffff' : fg, dark ? 0.28 : 0.22);
      const toastBg = dark ? mix(bg, '#ffffff', 0.2) : mix(fg, bg, 0.06);
      const tooltipBg = dark ? mix(bg, '#ffffff', 0.2) : mix(fg, bg, 0.12);
      const tooltipKey = mix(tooltipBg, '#ffffff', 0.18);

      /* diffs */
      const addedBg = mix(bg, SUCCESS, dark ? 0.16 : 0.14);
      const addedGutter = mix(bg, SUCCESS, dark ? 0.09 : 0.08);
      const addedMarker = dark ? '#41c977' : mix(SUCCESS, fg, 0.3);
      const deletedBg = mix(bg, DANGER, dark ? 0.16 : 0.13);
      const deletedGutter = mix(bg, DANGER, dark ? 0.09 : 0.07);
      const deletedMarker = dark ? '#fa423e' : mix(DANGER, fg, 0.25);

      /* the reasoning rows fade through a gradient built from the page colour */
      const thinkSelect = dark ? mix(bg, '#ffffff', 0.1) : mix(bg, fg, 0.035);

      return {
        '--dsw-alias-bg-base': bg,
        '--dsw-alias-bg-layer-1': layer1,
        '--dsw-alias-bg-layer-2': layer2,
        '--dsw-alias-bg-layer-3': layer3,
        '--dsw-alias-bg-overlay': overlay,
        '--dsw-alias-bg-module-platform': modulePlatform,
        '--dsw-alias-bg-multi-select': multiSelect,
        '--dsw-alias-bg-document-preview': documentPreview,
        '--dsw-alias-bg-document-selection': alpha(accent, 0.32),
        '--dsw-alias-bg-skeleton': alpha(dark ? '#ffffff' : fg, dark ? 0.08 : 0.05),
        '--dsw-alias-bg-mask-drop': alpha(layer3, 0.7),

        '--dsw-alias-border-l1': border1,
        '--dsw-alias-border-l2': border2,
        '--dsw-alias-border-l2-darkmode-thin': border2,
        '--dsw-alias-border-l3': border3,
        '--dsw-alias-border-l4': border4,
        '--dsw-alias-border-inverted': dark ? alpha('#ffffff', 0.06) : '#00000000',
        '--dsw-alias-border-inverted2': dark ? alpha('#ffffff', 0.1) : '#00000000',

        '--dsw-alias-label-primary': fg,
        '--dsw-alias-label-secondary': labelSecondary,
        '--dsw-alias-label-tertiary': labelTertiary,
        '--dsw-alias-label-caption': labelCaption,
        '--dsw-alias-label-dimmed': labelDimmed,
        '--dsw-alias-label-primary-dimmed': labelPrimaryDimmed,
        '--dsw-alias-label-primary-inverted': inkOn(contrast),
        '--dsw-alias-label-primary-foreground': inkOn(accent),
        '--dsw-alias-label-primary-bluish': labelBluish,
        '--dsw-alias-label-document-preview': labelPreview,

        '--dsw-alias-brand-primary': accent,
        '--dsw-alias-brand-primary-invert': accent,
        '--dsw-alias-brand-primary-new-colorprimary-new-color': accent,
        '--dsw-alias-brand-text': palette.heading,
        '--dsw-alias-button-primary-fill': accent,
        '--dsw-alias-button-primary-hover': primaryHover,
        '--dsw-alias-button-primary-dimmed': primaryDimmed,
        '--dsw-alias-button-info-fill': accent,
        '--dsw-alias-button-info-hover': primaryHover,
        '--dsw-alias-button-contrast-fill': contrast,
        '--dsw-alias-button-elevated-fill': elevated,
        '--dsw-alias-button-floating-fill': floating,
        '--dsw-alias-button-floating-hover': floatingHover,
        '--dsw-alias-button-ghost-active-fill': ghostFill,
        '--dsw-alias-button-ghost-active-hover': ghostHover,
        '--dsw-alias-button-ghost-active-border': ghostBorder,
        '--dsw-alias-link': palette.link,
        '--dsw-alias-state-business-primary': accent,
        '--dsw-alias-state-business-tertiary': businessTertiary,
        '--dsw-alias-state-idle-primary': idlePrimary,
        '--dsw-alias-state-success-tertiary': successTertiary,
        '--dsw-alias-state-warn-tertiary': warnTertiary,
        '--dsw-alias-interactive-bg-hover': washHover,
        '--dsw-alias-interactive-bg-active': washActive,
        '--dsw-alias-interactive-bg-hover-accent': washAccent,
        '--dsw-alias-interactive-bg-hover-solid': washSolid,

        '--dsw-alias-markdown-code-block': codeBg,
        '--dsw-alias-markdown-code-block-banner': codeBanner,
        '--dsw-alias-markdown-code-segment-selected': layer3,
        '--dsw-alias-markdown-code-segment-unselected': segmentUnselected,
        '--dsw-alias-markdown-inline-code': inlineCode,
        '--dsw-alias-markdown-citation': citation,
        '--dsw-alias-markdown-tag': markdownTag,
        '--dsw-alias-markdown-placeholder': markdownPlaceholder,

        '--dsw-alias-menu-icon': mix(fg, bg, dark ? 0.18 : 0.28),
        '--dsw-alias-menu-group-header-fill': menuGroupHeader,
        '--dsw-alias-scrollbar-bg-l1': scrollBar,
        '--dsw-alias-scrollbar-bg-l2': scrollBar2,
        '--dsw-alias-scrollbar-hover-l1': scrollHover,
        '--dsw-alias-scrollbar-hover-l2': scrollHover2,
        '--dsw-alias-switch-thumb': dark ? mix(fg, bg, 0.55) : '#ffffff',
        '--dsw-alias-toast-bg': toastBg,
        '--dsw-alias-toast-label': inkOn(toastBg),
        '--dsw-alias-tooltip-bg': tooltipBg,
        '--dsw-alias-tooltip-key-bg': tooltipKey,
        '--dsw-alias-turn-trigger-bg': codeBg,
        '--dsw-alias-turn-trigger-bg-hover': washHover,

        '--dsw-alias-code-diff-added': alpha(SUCCESS, dark ? 0.12 : 0.08),
        '--dsw-alias-code-diff-deleted': alpha(DANGER, dark ? 0.12 : 0.08),
        '--dsw-alias-file-diff-added-bg': addedBg,
        '--dsw-alias-file-diff-added-gutter': addedGutter,
        '--dsw-alias-file-diff-added-marker': addedMarker,
        '--dsw-alias-file-diff-deleted-bg': deletedBg,
        '--dsw-alias-file-diff-deleted-gutter': deletedGutter,
        '--dsw-alias-file-diff-deleted-marker': deletedMarker,

        '--dsw-menu-surface-fill': menuFill,
        '--dsw-specific-menu': 'var(--dsw-menu-surface-fill)',
        '--dsw-specific-bubble': bubble,
        '--dsw-specific-bubble-highlight': bubbleHighlight,
        '--dsw-specific-input-major': inputMajor,
        '--dsw-specific-login-input': loginInput,
        '--dsw-specific-selector': selector,
        '--dsw-specific-sidebar-fill': sidebar,
        '--dsw-specific-sidebar-nav-item-active': sidebarActive,
        '--dsw-specific-sidebar-nav-item-active-accent': sidebarAccent,
        '--dsw-specific-sidebar-nav-item-hover': sidebarHover,
        '--dsw-specific-tip': tip,

        '--shiki-foreground': fg,
        '--shiki-background': 'var(--dsw-alias-markdown-code-block)',
        '--shiki-token-constant': palette.number,
        '--shiki-token-string': palette.string,
        '--shiki-token-comment': palette.comment,
        '--shiki-token-keyword': palette.keyword,
        '--shiki-token-parameter': palette.type,
        '--shiki-token-function': palette.fn,
        '--shiki-token-string-expression': palette.string,
        '--shiki-token-punctuation': mix(fg, bg, dark ? 0.35 : 0.42),
        '--shiki-token-link': palette.link,

        '--dsw-linear-gradient-think': 'linear-gradient(180deg, ' + bg + ' 20.19%, ' + alpha(bg, 0) + ')',
        '--dsw-linear-think-select':
          'linear-gradient(180deg, ' + thinkSelect + ' 20.19%, ' + alpha(thinkSelect, 0) + ')',
      };
    }

    /** Fold a flat token map into the `{ light, dark }` shape the layer wants. */
    function asLayer(tokens) {
      const layer = {};
      for (const name of Object.keys(tokens)) {
        layer[name] = { light: tokens[name], dark: tokens[name] };
      }
      return layer;
    }

    /* ------------------------------------------------------------------ */
    /* belt-and-suspenders stylesheet                                      */
    /* ------------------------------------------------------------------ */

    /* ------------------------------------------------------------------ */
    /* token groups — surfaces always follow; ink is switch-controlled     */
    /* ------------------------------------------------------------------ */

    /** Token names that paint foreground ink: text, icons, brand accents, syntax colours. */
    const INK_TOKEN_NAMES = [
      '--dsw-alias-label-primary',
      '--dsw-alias-label-secondary',
      '--dsw-alias-label-tertiary',
      '--dsw-alias-label-caption',
      '--dsw-alias-label-dimmed',
      '--dsw-alias-label-primary-dimmed',
      '--dsw-alias-label-primary-inverted',
      '--dsw-alias-label-primary-foreground',
      '--dsw-alias-label-primary-bluish',
      '--dsw-alias-label-document-preview',
      '--dsw-alias-brand-primary',
      '--dsw-alias-brand-primary-invert',
      '--dsw-alias-brand-primary-new-colorprimary-new-color',
      '--dsw-alias-brand-text',
      '--dsw-alias-button-primary-fill',
      '--dsw-alias-button-primary-hover',
      '--dsw-alias-button-primary-dimmed',
      '--dsw-alias-button-info-fill',
      '--dsw-alias-button-info-hover',
      '--dsw-alias-button-contrast-fill',
      '--dsw-alias-button-elevated-fill',
      '--dsw-alias-button-floating-fill',
      '--dsw-alias-button-floating-hover',
      '--dsw-alias-button-ghost-active-fill',
      '--dsw-alias-button-ghost-active-hover',
      '--dsw-alias-button-ghost-active-border',
      '--dsw-alias-link',
      '--dsw-alias-state-business-primary',
      '--dsw-alias-state-business-tertiary',
      '--dsw-alias-state-idle-primary',
      '--dsw-alias-state-success-tertiary',
      '--dsw-alias-state-warn-tertiary',
      '--dsw-alias-menu-icon',
      '--dsw-alias-toast-label',
      '--shiki-foreground',
      '--shiki-token-constant',
      '--shiki-token-string',
      '--shiki-token-comment',
      '--shiki-token-keyword',
      '--shiki-token-parameter',
      '--shiki-token-function',
      '--shiki-token-string-expression',
      '--shiki-token-punctuation',
      '--shiki-token-link',
    ];

    /** The surface half (backgrounds, borders, scrollbar, fills) of a palette. */
    function surfaceTokens(palette) {
      const all = deriveTokens(palette);
      const out = {};
      for (const name of Object.keys(all)) {
        if (!INK_TOKEN_NAMES.includes(name)) out[name] = all[name];
      }
      return out;
    }

    /** The ink half (text, icons, accents, syntax) of a palette. */
    function inkTokens(palette) {
      const all = deriveTokens(palette);
      const out = {};
      for (const name of INK_TOKEN_NAMES) out[name] = all[name];
      return out;
    }

    /** Serialize a token map into declarations; optional !important. */
    function tokenBlockOf(tokens, important) {
      const suffix = important ? '!important' : '';
      return (
        Object.keys(tokens)
          .map((name) => name + ':' + tokens[name] + suffix)
          .join(';') + ';'
      );
    }

    /**
     * Compile the palette stylesheet for the current scope switches.
     *
     * Always: the window canvas colour; every surface token globally (layer
     * plus html/body/#root fallback) so all backgrounds follow the central
     * area; the full token set on the conversation root so the transcript —
     * markdown, bubbles, tool cards, reasoning rows, crumb header — follows
     * the palette including its ink; the conversation header rows pinned to
     * the palette text colour, because the host paints explicit colours there.
     *
     * Rest-of-UI switch: the ink set goes global (layer plus #root/body
     * fallback), the composer seat stops restoring stock ink, and the
     * host-painted sidebar and composer rows are pinned to the palette ink.
     *
     * Always: the left sidebar workspace names and the top current-session
     * title take the palette heading (H1) ink, matching Markdown headings.
     *
     * Brand switch: the brand row gets the full set, the palette sidebar fill,
     * and a subtree colour pin — both artwork pieces paint with currentColor.
     * @param palette - scheme data.
     * @param stock - stock token values captured before layering (nullable).
     * @param scopes - { brand, chrome } scope switches.
     * @returns stylesheet text.
     */
    function compileSheet(palette, stock, scopes) {
      /* Tinta renders quotes as 65% text over the page colour */
      const quoteInk = mix(palette.text, palette.bg, 0.35);
      const ruleBorder = alpha(palette.text, 0.18);
      const dark = palette.scheme === 'dark';
      const sidebarFill = dark ? mix(palette.bg, '#ffffff', 0.03) : mix(palette.bg, palette.text, 0.035);
      const allTokens = deriveTokens(palette);
      const allBlock = tokenBlockOf(allTokens);
      const surfaceBlock = tokenBlockOf(surfaceTokens(palette));
      /* DSH's CSS-module markdown class is now `GRA1Wq_markdown` (no trailing
         underscore) while older builds used `_markdown_`; match both so the
         palette's heading / link / quote / inline-code ink keeps applying. */
      const mdScope = scopes.chrome
        ? '#root [class*="markdown" i]'
        : '[data-conversation-content] [class*="markdown" i]';

      const out = [
        /* the window canvas follows the palette in every scope combination */
        ':root,html,body{background-color:' + palette.bg + '}',
        /* every surface follows the palette by default, everywhere */
        '#root{' + surfaceBlock + '}',
        'body{' + tokenBlockOf(surfaceTokens(palette), true) + '}',
        /* the conversation column carries the full set, ink included */
        '[data-conversation-content]{' + allBlock + '}',
        mdScope + ' :where(h1,h2,h3,h4,h5,h6){color:' + palette.heading + '}',
        /* the reader underlines h1 with the accent colour */
        mdScope + ' :where(h1){border-bottom:2px solid ' + palette.accent + ';padding-bottom:8px}',
        mdScope + ' :where(a){color:' + palette.link + '}',
        mdScope + ' :where(a:focus,a:hover){text-decoration-color:' + palette.link + '}',
        /* quotes: 65% text ink over a 4px blockquoteBorder bar */
        mdScope + ' :where(blockquote){border-left:4px solid ' + palette.border + ';color:' + quoteInk + '}',
        /* inline chips take the code ink on the codeBackground chip */
        mdScope + ' :where(:not(pre)>code){color:' + palette.code + '}',
        /* code blocks take the code ink, like the reader's plain code lines */
        '[data-conversation-content] :where([class*="markdown" i]) .md-code-block{color:' + palette.code + '}',
        /* tables and rules follow the reader: full 1px grid in 18% text ink,
           codeBackground headers and symmetric 6/13 padding (the host zeroes
           the first/last cell padding for its borderless table look) */
        mdScope + ' :where(table){border-collapse:collapse;margin:1em 0}',
        mdScope + ' :where(th,td){border:1px solid ' + ruleBorder + ';padding:6px 13px}',
        mdScope + ' th:first-child, ' + mdScope + ' td:first-child{padding-left:13px}',
        mdScope + ' th:last-child, ' + mdScope + ' td:last-child{padding-right:13px}',
        mdScope + ' :where(th){background:' + palette.codeBg + '}',
        mdScope + ' :where(hr){background:' + ruleBorder + '}',
        /* syntax colours: the compact transcript forces inherit on spans, so
           restore each token colour from its own inline CSS variable */
        ...[
          '--shiki-token-keyword',
          '--shiki-token-constant',
          '--shiki-token-comment',
          '--shiki-token-function',
          '--shiki-token-parameter',
          '--shiki-token-punctuation',
          '--shiki-token-link',
          '--shiki-token-string',
          '--shiki-token-string-expression',
        ].map(
          (name) =>
            '[data-conversation-content] span[style*="' + name + '"]{color:var(' + name + ')!important}',
        ),
        /* the conversation header is part of the always-themed middle column;
           the host paints explicit colours on these rows, so pin them */
        '[data-conversation-content] :is([class*="_header"]:has([class*="_crumb"]),[class*="_crumbs"],[class*="_crumbSeg"],[class*="_titleRow"],[class*="_titleCluster"],[class*="_viewTabs"],[class*="_tab"],[class*="_tabLabel"],[class*="_viewsMore"],[class*="_headerLeading"],[class*="_headerUtilities"],[class*="_headerActions"]) :where(span,div,button,svg,a){color:' + palette.text + '!important}',
      ];

      if (!scopes.chrome && stock !== null) {
        /* the composer seat hangs inside the conversation root; with the
           rest-of-UI ink switched off it keeps its own stock ink while its
           surface follows the palette like every other background */
        const stockInk = {};
        for (const name of INK_TOKEN_NAMES) {
          if (stock[name]) stockInk[name] = stock[name];
        }
        if (Object.keys(stockInk).length > 0) {
          out.push('[data-composer-seat]{' + tokenBlockOf(stockInk) + '}');
        }
      }

      if (scopes.chrome) {
        /* ink goes global: layer (see applyPalette) plus the stylesheet
           fallback on the mount root and body itself */
        out.push('#root{' + allBlock + '}');
        out.push('body{' + tokenBlockOf(allTokens, true) + 'color:' + palette.text + '!important}');
        /* the host stylesheets paint explicit colours on these sidebar rows —
           inheritance cannot reach them, so pin the palette ink (the brand
           row is governed by its own switch and stays out of this list) */
        const ink = palette.text;
        out.push(
          ':is([class*="_sidebarCol"],[class*="_rail"],[class*="_railIn"]) :where([class*="_newSession"],[class*="_newSessionLabel"],[class*="_newSessionShortcut"],[class*="_panelRow"],[class*="_panelTitle"],[class*="_panelIcon"],[class*="_panelGlyph"],[class*="_sectionHeader"],[class*="_sectionLabel"],[class*="_iconButton"],[class*="_sessionRow"],[class*="_projectRow"],[class*="_projectText"],[class*="_folder"],[class*="_groupTitle"],[class*="_title"],[class*="_time"],[class*="_meta"],[class*="_timestamp"],[class*="_chevron"],[class*="_arrow"],[class*="_dot"],[class*="_search"],[class*="_searchInput"],[class*="_searchButton"],[class*="_searchStatus"],[class*="_searchResultHeading"],[class*="_searchResultTitle"],[class*="_searchResultMeta"],[class*="_searchResultSnippet"],[class*="_searchResultWorkspace"],[class*="_sessionOverflowButton"],[class*="_hoverTitle"],[class*="_hoverPath"],[class*="_hoverTime"],[class*="_hoverStatus"],[class*="_footArea"],[class*="_footerActions"],[class*="_settingsArea"],[class*="_buildVersion"],[class*="_copyVersion"],[class*="_localBuildTitle"],[class*="_fallbackBrandName"],[class*="_localBuildTitle"],[class*="_moreAnchor"],[class*="_moreMenu"],[class*="_regionArea"],[class*="_quietBars"],[class*="_topStrip"]){color:' + ink + '!important}',
        );
        out.push(
          ':is([class*="_sidebarCol"],[class*="_rail"],[class*="_railIn"]) :where([class*="_searchInput"])::placeholder{color:' + ink + '!important}',
        );
        /* composer toolbar and status rows read tokens through vars, but the
           host paints a few explicitly — pin them under the same scope */
        out.push(
          ':is([data-composer-seat],[class*="_composerStack"],[class*="_composerHero"],[class*="_dock"]) :where(span,div,button,svg){color:inherit}',
        );
      }

      /* Workspace names in the left sidebar and the current session name in
         the top header follow the palette's H1 ink. These two spots are
         host-painted and outside the conversation content, so they need their
         own !important pins; they stay H1-coloured in every scope combination
         (including when the rest-of-UI ink switch pins the sidebar to text). */
      out.push(
        ':is([class*="_sidebarCol"],[class*="_rail"],[class*="_railIn"]) [class*="_projectRow"] [class*="_projectText"] [class*="_title"]{color:' + palette.heading + '!important}',
      );
      out.push(
        'header[class*="_header"] [class*="_titleCluster"] [class*="_crumbCurrent"],[class*="_titleCluster"] [class*="_crumbCurrent"]{color:' + palette.heading + '!important}',
      );

      if (scopes.brand) {
        /* the lockup takes the palette heading ink (H1 colour), like the
           reader's own title colour */
        out.push('[class*="_logoRow"]{' + allBlock + 'color:' + palette.heading + ';background-color:' + sidebarFill + '}');
        /* the whale mark and the wordmark paint with currentColor; pin the
           subtree so the host's own colour declarations cannot win */
        out.push('[class*="_logoRow"] :where(span,svg,div,button,a,img){color:inherit!important}');
        out.push('[class*="_brandIdentity"],[class*="_brandMark"],[class*="_brandName"]{color:' + palette.heading + '!important}');
        out.push('[class*="_brandIdentity"] :where(span,svg,div){color:inherit!important}');
      }

      return out.join('\n');
    }

    /** The palette-independent stylesheet for the settings page UI. */
    const UI_STYLE_TEXT = [
      '.dcs-page{display:flex;flex-direction:column;gap:16px;padding:20px 24px 32px;max-width:760px}',
      '.dcs-page-head{display:flex;flex-direction:column;gap:4px}',
      '.dcs-page-title{color:var(--dsw-alias-label-primary);font-size:16px;font-weight:500;line-height:24px}',
      '.dcs-page-desc{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}',
      '.dcs-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}',
      '.dcs-card{box-sizing:border-box;display:flex;flex-direction:column;gap:6px;padding:8px;font:inherit;color:var(--dsw-alias-label-primary);text-align:left;cursor:pointer;background:0 0;border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md)}',
      '.dcs-card:hover{background:var(--dsw-alias-interactive-bg-hover)}',
      ".dcs-card[aria-pressed='true']{border-color:var(--dsw-alias-brand-primary);box-shadow:inset 0 0 0 1px var(--dsw-alias-brand-primary)}",
      '.dcs-preview{display:flex;align-items:center;justify-content:space-between;gap:6px;height:44px;padding:0 9px;border-radius:var(--dsw-radius-xs);border:.5px solid transparent;overflow:hidden}',
      '.dcs-preview-strong{font-size:15px;font-weight:600;line-height:1}',
      '.dcs-preview-stack{display:flex;flex-direction:column;gap:3px;align-items:flex-end}',
      '.dcs-dots{display:flex;align-items:center;gap:3px}',
      '.dcs-dot{width:7px;height:7px;border-radius:50%}',
      '.dcs-preview-line{height:2px;border-radius:1px}',
      '.dcs-name{display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:12px;line-height:16px;color:var(--dsw-alias-label-primary)}',
      '.dcs-tag{font-size:10px;line-height:14px;color:var(--dsw-alias-label-tertiary);border:.5px solid var(--dsw-alias-border-l2);border-radius:999px;padding:0 5px;flex:none}',
      '.dcs-scopes{display:flex;flex-direction:column;gap:8px}',
      '.dcs-switchrow{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:10px 12px;border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md)}',
      '.dcs-switchtitle{font-size:12px;line-height:18px;color:var(--dsw-alias-label-primary)}',
      '.dcs-switchdesc{font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary);margin-top:2px}',
      '.dcs-switch{position:relative;flex:none;width:36px;height:20px;border-radius:999px;border:.5px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-interactive-bg-hover-solid);cursor:pointer;padding:0;transition:background .15s,border-color .15s}',
      ".dcs-switch[aria-checked='true']{background:var(--dsw-alias-brand-primary);border-color:transparent}",
      '.dcs-knob{position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:var(--dsw-alias-switch-thumb);transition:left .15s}',
      ".dcs-switch[aria-checked='true'] .dcs-knob{left:18px}",
      '.dcs-status-head{display:flex;flex-direction:column;gap:2px;margin-top:4px}',
      '.dcs-status-title{font-size:14px;line-height:22px;color:var(--dsw-alias-label-primary)}',
      '.dcs-status-desc{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}',
      '.dcs-colors{display:flex;flex-direction:column;gap:6px}',
      '.dcs-colorrow{display:flex;align-items:center;gap:10px;padding:6px 2px}',
      '.dcs-colorlabel{font-size:12px;line-height:18px;color:var(--dsw-alias-label-primary);min-width:96px}',
      '.dcs-color{width:34px;height:22px;padding:0;border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-xs);background:0 0;cursor:pointer}',
      '.dcs-colorvalue{font-size:11px;color:var(--dsw-alias-label-tertiary);font-family:var(--ds-font-family-code)}',
      '.dcs-hex{width:92px;box-sizing:border-box;padding:2px 6px;border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-xs);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:11px;line-height:16px;font-family:var(--ds-font-family-code);text-transform:lowercase}',
      '.dcs-hex:focus{outline:none;border-color:var(--dsw-alias-brand-primary)}',
      '.dcs-follow{margin-left:auto;border:0;background:0 0;padding:2px 0;color:var(--dsw-alias-link);font:inherit;font-size:12px;line-height:18px;cursor:pointer}',
      '.dcs-follow:hover{text-decoration:underline}',
      '.dcs-follow:disabled{color:var(--dsw-alias-label-tertiary);cursor:default;text-decoration:none}',
      '.dcs-alpha{flex:1;max-width:180px}',
      '.dcs-reset{align-self:flex-start;border:0;background:0 0;padding:2px 0;color:var(--dsw-alias-link);font:inherit;font-size:12px;line-height:18px;cursor:pointer}',
      '.dcs-reset:hover{text-decoration:underline}',
    ].join('\n');

    /** Install (once) and return a plugin-owned style node. */
    function ensureStyleNode(id) {
      let node = document.getElementById(id);
      if (node === null) {
        node = document.createElement('style');
        node.id = id;
        node.dataset.plugin = 'dsh-color-style';
        document.head.appendChild(node);
      }
      return node;
    }

    /* ------------------------------------------------------------------ */
    /* copy                                                                */
    /* ------------------------------------------------------------------ */

    const DICTIONARIES = {
      zh: {
        nav: '配色方案',
        title: '配色方案',
        description:
          '十种来自 Markdown 阅读器的阅读配色：所有背景色与中间对话区（含文字）默认跟随方案；下方开关可让品牌标识行或其余界面的文字与图标也跟随。',
        reset: '恢复默认外观',
        light: '浅色',
        dark: '深色',
        'scheme.paper': '纸卷',
        'scheme.sakura': '樱雪',
        'scheme.arctic': '冰原',
        'scheme.meadow': '草甸',
        'scheme.dusk': '暮光',
        'scheme.midnight': '午夜',
        'scheme.dracula': '德古拉',
        'scheme.forest': '幽林',
        'scheme.ember': '余烬',
        'scheme.abyss': '深渊',
        'scope.brand.title': '品牌标识区域',
        'scope.brand.desc': '左上角标识行的文字与图标跟随方案的标题色 H1（背景默认已跟随；默认关闭）。',
        'scope.chrome.title': '其余界面区域',
        'scope.chrome.desc': '对话区以外界面的文字与图标也跟随方案（背景默认已跟随；默认关闭）。',
        'status.title': '会话状态背景',
        'status.desc': '通用的会话行状态色（与配色方案无关）：工作中黄色扫光、完成未读绿色、等待选择橙色闪烁、异常红色；打开会话即视为已读，右键菜单可重新标记未读。停留在插件、待办等主面板时完成的会话会保留为完成未读，回到该会话后再清除。',
        'status.working': '正在工作',
        'status.completed': '完成未读',
        'status.attention': '等待选择',
        'status.error': '异常',
        'status.alpha': '背景浓度',
        'status.speed': '扫光速度',
        'menu.markUnread': '标记为未读',
        'userMessage.title': '用户消息区域',
        'userMessage.desc': '对话里显示你历史输入的用户消息气泡：可以单独指定它的文字颜色与背景色；点「跟随主题」恢复为跟随当前配色方案（默认）。',
        'userMessage.bg': '背景色',
        'userMessage.text': '文字颜色',
        'userMessage.follow': '跟随主题',
      },
      en: {
        nav: 'Colour schemes',
        title: 'Colour schemes',
        description:
          'Ten reading palettes from the Markdown viewer. Every surface and the central conversation (ink included) follow the palette by default; the switches below extend the ink to the brand lockup or the rest of the interface.',
        reset: 'Restore default appearance',
        light: 'Light',
        dark: 'Dark',
        'scheme.paper': 'Paper',
        'scheme.sakura': 'Sakura',
        'scheme.arctic': 'Arctic',
        'scheme.meadow': 'Meadow',
        'scheme.dusk': 'Dusk',
        'scheme.midnight': 'Midnight',
        'scheme.dracula': 'Dracula',
        'scheme.forest': 'Forest',
        'scheme.ember': 'Ember',
        'scheme.abyss': 'Abyss',
        'scope.brand.title': 'Brand lockup',
        'scope.brand.desc': 'The top-left brand row follows the palette ink too (surfaces already follow; off by default).',
        'scope.chrome.title': 'Rest of the interface',
        'scope.chrome.desc': 'Ink outside the conversation follows the palette too (surfaces already follow; off by default).',
        'status.title': 'Session status colours',
        'status.desc': 'Status backgrounds for session rows (independent of the palette): yellow sweep while working, green when finished unread, flashing orange when the session needs a choice, red on errors. Opening a session marks it read; the right-click menu can mark it unread again. A turn that finishes while a Plugins/Todo main panel is open stays finished-unread and clears when you return to that session.',
        'status.working': 'Working',
        'status.completed': 'Finished unread',
        'status.attention': 'Needs a choice',
        'status.error': 'Error',
        'status.alpha': 'Tint strength',
        'status.speed': 'Sweep speed',
        'menu.markUnread': 'Mark unread',
        'userMessage.title': 'User messages',
        'userMessage.desc': 'The bubbles that show your earlier inputs in the transcript: give them their own text colour and background; "Follow theme" falls back to the active palette (default).',
        'userMessage.bg': 'Background',
        'userMessage.text': 'Text colour',
        'userMessage.follow': 'Follow theme',
      },
    };

    /* ------------------------------------------------------------------ */
    /* plugin                                                              */
    /* ------------------------------------------------------------------ */

    return {
      inject: ['slots', 'theme', 'locale', 'contextMenus', 'uiSession', 'uiSession.sessionStatus', 'layout'],
      apply(ctx) {
        const theme = ctx.theme;
        const locale = ctx.locale;

        ctx.effect(() => locale.register(LOCALE_NS, DICTIONARIES), 'color-style: dictionaries');

        /** Subscribers that need a re-render (React state bumpers). */
        const waiters = new Set();
        let activeId = null;
        let layer = null;
        let chromeLayer = null;
        let writing = false;
        let reasserts = 0;
        let brandScope = readScope(BRAND_SCOPE_KEY);
        let chromeScope = readScope(CHROME_SCOPE_KEY);

        function bump() {
          for (const waiter of Array.from(waiters)) {
            try {
              waiter();
            } catch (error) {
              /* a torn-down component must not break the others */
            }
          }
        }

        function readStored() {
          try {
            const local = window.localStorage.getItem(STORAGE_KEY);
            if (local !== null) return local;
          } catch (error) {
            /* private mode: fall through to the cookie mirror */
          }
          /* Cookie fallback — cookies are not port-scoped, so the selection
             survives the Host re-binding the GUI to a new port after a
             restart, which localStorage (origin = scheme+host+PORT) does not. */
          try {
            const match = document.cookie.match(/(?:^|;\s*)dsh\.color-style\.active=([^;]*)/);
            if (match !== null && match[1] !== '') return decodeURIComponent(match[1]);
          } catch (error) {
            /* cookie unavailable: selection stays page-local */
          }
          return null;
        }

        function writeStored(value) {
          try {
            if (value === null) window.localStorage.removeItem(STORAGE_KEY);
            else window.localStorage.setItem(STORAGE_KEY, value);
          } catch (error) {
            /* private mode: the palette stays for this page only */
          }
          try {
            if (value === null) {
              document.cookie = 'dsh.color-style.active=; Max-Age=0; Path=/; SameSite=Lax';
            } else {
              document.cookie =
                'dsh.color-style.active=' + encodeURIComponent(value) +
                '; Max-Age=31536000; Path=/; SameSite=Lax';
            }
          } catch (error) {
            /* cookie unavailable: localStorage remains the store */
          }
        }

        /** Read one scope switch (localStorage first, cookie mirror second). */
        function readScope(key) {
          try {
            const local = window.localStorage.getItem(key);
            if (local !== null) return local === '1';
          } catch (error) {
            /* fall through to the cookie mirror */
          }
          try {
            const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const match = document.cookie.match(new RegExp('(?:^|;\\s*)' + escaped + '=([^;]*)'));
            if (match !== null && match[1] !== '') return decodeURIComponent(match[1]) === '1';
          } catch (error) {
            /* cookie unavailable: the switch stays off */
          }
          return false;
        }

        function writeScope(key, value) {
          try {
            if (value) window.localStorage.setItem(key, '1');
            else window.localStorage.removeItem(key);
          } catch (error) {
            /* private mode: the switch stays for this page only */
          }
          try {
            if (value) document.cookie = key + '=1; Max-Age=31536000; Path=/; SameSite=Lax';
            else document.cookie = key + '=; Max-Age=0; Path=/; SameSite=Lax';
          } catch (error) {
            /* cookie unavailable: localStorage remains the store */
          }
        }

        /** Adopt a selection left by the predecessor tinta-themes bundle. */
        function migrateLegacyStorage() {
          try {
            const legacy = window.localStorage.getItem(LEGACY_STORAGE_KEY);
            if (legacy !== null) {
              window.localStorage.removeItem(LEGACY_STORAGE_KEY);
              if (readStored() === null && paletteById(legacy) !== null) writeStored(legacy);
            }
          } catch (error) {
            /* storage unavailable: nothing to migrate */
          }
        }

        /** Stock token values, captured while no layer is applied. */
        function captureStockTokens(names) {
          try {
            const style = window.getComputedStyle(document.body);
            const stock = {};
            for (const name of names) stock[name] = style.getPropertyValue(name).trim();
            return stock;
          } catch (error) {
            return null;
          }
        }

        /** Drop every layer and the injected sheet. */
        function dropPalette() {
          if (layer !== null) {
            layer();
            layer = null;
          }
          if (chromeLayer !== null) {
            chromeLayer();
            chromeLayer = null;
          }
          const sheet = document.getElementById(STYLE_NODE_ID);
          if (sheet !== null) sheet.textContent = '';
          activeId = null;
        }

        function applyPalette(id) {
          const palette = paletteById(id);
          if (palette === null) return;
          writing = true;
          try {
            theme.setTheme(palette.scheme);
            dropPalette();
            const stock = captureStockTokens(Object.keys(deriveTokens(palette)));
            /* surfaces always follow, everywhere (backgrounds, borders,
               scrollbar, fills) — this is the group the Host folds reliably */
            layer = theme.overrideTokens(LAYER_SOURCE, asLayer(surfaceTokens(palette)));
            /* rest-of-UI switch: ink follows too */
            if (chromeScope) {
              chromeLayer = theme.overrideTokens(CHROME_LAYER_SOURCE, asLayer(inkTokens(palette)));
            }
            ensureStyleNode(STYLE_NODE_ID).textContent = compileSheet(palette, stock, {
              brand: brandScope,
              chrome: chromeScope,
            });
            activeId = palette.id;
            writeStored(palette.id);
          } catch (error) {
            dropPalette();
          } finally {
            writing = false;
          }
          bump();
        }

        function selectPalette(id) {
          reasserts = 0;
          applyPalette(id);
        }

        function clearPalette() {
          reasserts = 0;
          writing = true;
          try {
            dropPalette();
            writeStored(null);
          } finally {
            writing = false;
          }
          bump();
        }

        function toggleScope(kind) {
          if (kind === 'brand') {
            brandScope = !brandScope;
            writeScope(BRAND_SCOPE_KEY, brandScope);
          } else {
            chromeScope = !chromeScope;
            writeScope(CHROME_SCOPE_KEY, chromeScope);
          }
          if (activeId !== null) applyPalette(activeId);
          bump();
        }

        /* ---------------------------------------------------------------- */
        /* session status backgrounds (scheme independent)                   */
        /* ---------------------------------------------------------------- */

        const statusColors = readStatusColors();
        let statusAlpha = readStatusAlpha();
        let statusSpeed = readStatusSpeed();
        const userMessageColors = readUserMessageColors();
        const manualUnread = readUnreadSet();
        const errorSessions = new Set();
        // Sessions whose turn finished while a global main panel (Plugins, Todo,
        // …) hid the Conversation. DSH's reading acknowledgement only looks at
        // the retained main-view binding, so it treats the still-open session
        // as viewed and silently marks the completion read. Remember them here,
        // mark them unread in the Host reading table, and clear them when the
        // reader comes back to that session.
        const awayCompleted = new Set();
        let statusService = null;
        let panelWasActive = null;
        let awayClearTimer = 0;
        // Turn-error nodes the user has already seen. A transcript keeps its
        // historical error row when the tab is remounted, so without this the
        // body observer would re-mark a session red immediately after the
        // reader opened it. React may reuse the same DOM node for a later
        // error, so the acknowledged signature (all current error rows' text,
        // in order) is what distinguishes history from a new failure.
        const acknowledgedErrorSignatures = new Map();
        let statusSnapshot = new Map();
        let statusFrame = 0;

        function readStatusColors() {
          const colors = { ...DEFAULT_STATUS_COLORS };
          try {
            const raw = window.localStorage.getItem(STATUS_COLORS_KEY);
            if (raw !== null) {
              const parsed = JSON.parse(raw);
              for (const key of Object.keys(colors)) {
                if (typeof parsed[key] === 'string' && /^#[0-9a-f]{6}$/i.test(parsed[key])) colors[key] = parsed[key];
              }
            }
          } catch (error) {
            /* defaults */
          }
          return colors;
        }

        function writeStatusColors() {
          try {
            window.localStorage.setItem(STATUS_COLORS_KEY, JSON.stringify(statusColors));
          } catch (error) {
            /* private mode */
          }
        }

        function readStatusAlpha() {
          try {
            const n = Number(window.localStorage.getItem(STATUS_ALPHA_KEY));
            return Number.isFinite(n) && n > 0 ? Math.min(60, Math.max(8, n)) : 26;
          } catch (error) {
            return 26;
          }
        }

        function writeStatusAlpha() {
          try {
            window.localStorage.setItem(STATUS_ALPHA_KEY, String(statusAlpha));
          } catch (error) {
            /* private mode */
          }
        }

        function readStatusSpeed() {
          try {
            const n = Number(window.localStorage.getItem(STATUS_SPEED_KEY));
            return Number.isFinite(n) && n > 0 ? Math.min(8, Math.max(1, n)) : 3;
          } catch (error) {
            return 3;
          }
        }

        function writeStatusSpeed() {
          try {
            window.localStorage.setItem(STATUS_SPEED_KEY, String(statusSpeed));
          } catch (error) {
            /* private mode */
          }
        }

        /* ---- user message bubbles (historical user input) ---- */

        const HEX_COLOR = /^#[0-9a-f]{6}$/i;

        function normalizeColor(value) {
          const text = String(value == null ? '' : value).trim().toLowerCase().replace(/^#/, '');
          if (/^[0-9a-f]{6}$/.test(text)) return '#' + text;
          if (/^[0-9a-f]{3}$/.test(text)) {
            return '#' + text[0] + text[0] + text[1] + text[1] + text[2] + text[2];
          }
          return '';
        }

        function readUserMessageColors() {
          try {
            const raw = window.localStorage.getItem(USER_MESSAGE_COLORS_KEY);
            if (raw === null) return { text: '', bg: '' };
            const parsed = JSON.parse(raw);
            return {
              text: normalizeColor(parsed && parsed.text),
              bg: normalizeColor(parsed && parsed.bg),
            };
          } catch (error) {
            return { text: '', bg: '' };
          }
        }

        function writeUserMessageColors(colors) {
          try {
            window.localStorage.setItem(
              USER_MESSAGE_COLORS_KEY,
              JSON.stringify({ text: colors.text, bg: colors.bg }),
            );
          } catch (error) {
            /* private mode: the value still applies until reload */
          }
        }

        /**
         * Paint the user's own colours onto the user-message bubbles in the
         * transcript. The host renders each earlier user input through
         * `UserMessageBubble`, which carries `data-message-bubble`; one
         * authoritative rule on that attribute wins without touching host DOM.
         */
        function compileUserMessageSheet(colors) {
          const bubble = '[data-message-bubble]';
          const rules = [];
          if (colors.bg !== '') rules.push(bubble + '{background:' + colors.bg + ' !important}');
          if (colors.text !== '') {
            rules.push(bubble + ',' + bubble + ' *{color:' + colors.text + ' !important}');
          }
          return rules.join('\n');
        }

        function refreshUserMessageSheet() {
          ensureStyleNode(USER_MESSAGE_STYLE_NODE_ID).textContent = compileUserMessageSheet(userMessageColors);
        }

        function readUnreadSet() {
          try {
            const raw = window.localStorage.getItem(STATUS_UNREAD_KEY);
            const list = JSON.parse(raw);
            return new Set(Array.isArray(list) ? list.filter((id) => typeof id === 'string') : []);
          } catch (error) {
            return new Set();
          }
        }

        function writeUnreadSet() {
          try {
            if (manualUnread.size > 0) window.localStorage.setItem(STATUS_UNREAD_KEY, JSON.stringify([...manualUnread]));
            else window.localStorage.removeItem(STATUS_UNREAD_KEY);
          } catch (error) {
            /* private mode */
          }
        }

        /** Compile the session-status stylesheet from the configured colours. */
        function compileStatusSheet() {
          const pct = statusAlpha;
          const accentPct = Math.min(70, pct + 26);
          const row = '[data-row-key^="session:"]';
          return [
            row + '[aria-selected="true"]{border:1px solid var(--dsw-alias-brand-primary)!important;box-shadow:0 0 12px color-mix(in srgb, var(--dsw-alias-brand-primary) 35%, transparent)!important;box-sizing:border-box}',
            row + '[' + STATUS_STATE_ATTR + '="working"]{background-color:color-mix(in srgb, ' + statusColors.working + ' ' + pct + '%, transparent)!important;background-image:linear-gradient(90deg, transparent 0%, color-mix(in srgb, ' + statusColors.working + ' ' + accentPct + '%, transparent) 50%, transparent 100%);background-size:200% 100%;animation:dcs-status-sweep ' + statusSpeed + 's linear infinite}',
            row + '[' + STATUS_STATE_ATTR + '="completed"]{background-color:color-mix(in srgb, ' + statusColors.completed + ' ' + Math.min(70, pct + 4) + '%, transparent)!important}',
            row + '[' + STATUS_STATE_ATTR + '="attention"]{animation:dcs-status-blink 1.2s steps(2,end) infinite}',
            row + '[' + STATUS_STATE_ATTR + '="error"]{background-color:color-mix(in srgb, ' + statusColors.error + ' ' + Math.min(70, pct + 4) + '%, transparent)!important}',
            '@keyframes dcs-status-sweep{from{background-position:200% 0}to{background-position:-200% 0}}',
            '@keyframes dcs-status-blink{0%,100%{background-color:color-mix(in srgb, ' + statusColors.attention + ' ' + accentPct + '%, transparent)}50%{background-color:transparent}}',
          ].join('\n');
        }

        function refreshStatusSheet() {
          ensureStyleNode(STATUS_NODE_ID).textContent = compileStatusSheet();
          // Publish the same palette as CSS variables so sibling panels (for
          // example the global-todo list) can paint their own state backgrounds
          // from the user's session-status colours instead of hardcoded hues.
          const root = typeof document !== 'undefined' ? document.documentElement : null;
          if (root !== null && root !== undefined && typeof root.style.setProperty === 'function') {
            root.style.setProperty('--dcs-status-working', statusColors.working);
            root.style.setProperty('--dcs-status-completed', statusColors.completed);
            root.style.setProperty('--dcs-status-attention', statusColors.attention);
            root.style.setProperty('--dcs-status-error', statusColors.error);
            root.style.setProperty('--dcs-status-alpha', String(statusAlpha));
            root.style.setProperty('--dcs-status-speed', String(statusSpeed) + 's');
          }
        }

        /** Resolve the visual state of one session id. */
        function stateOf(id) {
          if (errorSessions.has(id)) return 'error';
          if (manualUnread.has(id)) return 'completed';
          const status = statusSnapshot.get(id);
          if (status !== undefined && status !== null) {
            if (status.pendingInteraction !== undefined && status.pendingInteraction !== null) return 'attention';
            if (status.running === true) return 'working';
            if (status.completionUnread === true) return 'completed';
          }
          return null;
        }

        /** Remember the error rows currently visible for one session, so a
         *  historical `_turnErrorRow` cannot re-raise the red state after the
         *  reader has already viewed it. */
        function acknowledgeErrorNodes(id) {
          if (typeof id !== 'string' || id === '') return;
          let rows;
          try {
            rows = document.querySelectorAll('[class*="_turnErrorRow"]');
          } catch (error) {
            return;
          }
          const signature = [];
          for (const node of rows) {
            const host = node.closest('[data-conversation-session]');
            if (host !== null && host.getAttribute('data-conversation-session') === id) {
              signature.push(node.textContent ?? '');
            }
          }
          acknowledgedErrorSignatures.set(id, signature.join('\u0000'));
        }

        /** Text signature of the error rows currently mounted for one session. */
        function errorSignatureFor(rows, id) {
          const signature = [];
          for (const node of rows) {
            const host = node.closest('[data-conversation-session]');
            if (host !== null && host.getAttribute('data-conversation-session') === id) {
              signature.push(node.textContent ?? '');
            }
          }
          return signature.join('\u0000');
        }

        /** Session id of the row the reader currently has selected ('' if none). */
        function activeSessionId() {
          try {
            const active = document.querySelector('[data-row-key^="session:"][aria-selected="true"]');
            return active === null ? '' : (active.getAttribute('data-row-key') ?? '').slice('session:'.length);
          } catch (error) {
            return '';
          }
        }

        /** Main-view Session id from the controller even while a global panel hides the row selection. */
        function mainViewSessionId() {
          const active = activeSessionId();
          if (active !== '') return active;
          try {
            const current = ctx.uiSession?.adapter?.current?.getSnapshot?.();
            const key = current?.key;
            if (typeof key === 'string') return key;
          } catch (error) {
            /* adapter shape changed; the selected row is the fallback */
          }
          return '';
        }

        /** Whether a global central panel (Plugins, Todo, …) currently hides the Conversation. */
        function panelIsActive() {
          try {
            const layout = ctx.get('layout') ?? ctx.layout;
            const info = layout?.panelInfo?.getSnapshot?.();
            if (info !== undefined) return info.activePanelId !== null;
          } catch (error) {
            /* fall through to the DOM marker */
          }
          try {
            return document.querySelector('[data-global-panel]') !== null;
          } catch (error) {
            return false;
          }
        }

        /** Send a Host "read" for a completion this plugin marked unread while away. */
        function clearAwayOnHost(id) {
          if (!awayCompleted.has(id)) return;
          awayCompleted.delete(id);
          if (statusService === null) return;
          try {
            void statusService.mark(id, false).catch(() => {});
          } catch (error) {
            /* reading state unavailable; the next open will refresh it */
          }
        }

        /** Clear the returned-to session once the panel has closed and its row is active again. */
        function clearAwayForActiveSession() {
          window.clearTimeout(awayClearTimer);
          let tries = 6;
          const attempt = () => {
            const id = mainViewSessionId();
            if (id !== '') {
              clearAwayOnHost(id);
              return;
            }
            tries -= 1;
            if (tries > 0) awayClearTimer = window.setTimeout(attempt, 50);
          };
          attempt();
        }

        /** Detect leaving a main panel so a completion shown while away is acknowledged again. */
        function observePanelState() {
          const active = panelIsActive();
          if (panelWasActive === true && !active) clearAwayForActiveSession();
          panelWasActive = active;
        }

        /** Paint every rendered session row with its state attribute. */
        function applyStatuses() {
          observePanelState();
          let rows;
          try {
            rows = document.querySelectorAll('[data-row-key^="session:"]');
          } catch (error) {
            return;
          }
          // Selecting a row is "the reader has seen it": clear a red error
          // state even when the row was opened by a keyboard/session switch
          // rather than a click on its title. Only the error layer is cleared;
          // an explicit "mark unread" stays green until its own click.
          const activeSession = activeSessionId();
          if (activeSession !== '' && errorSessions.has(activeSession)) {
            acknowledgeErrorNodes(activeSession);
            errorSessions.delete(activeSession);
          }
          for (const row of rows) {
            const key = row.getAttribute('data-row-key') ?? '';
            const id = key.slice('session:'.length);
            const state = stateOf(id);
            if (state === null) {
              if (row.hasAttribute(STATUS_STATE_ATTR)) row.removeAttribute(STATUS_STATE_ATTR);
            } else if (row.getAttribute(STATUS_STATE_ATTR) !== state) {
              row.setAttribute(STATUS_STATE_ATTR, state);
            }
          }
        }

        function scheduleStatuses() {
          if (statusFrame !== 0) return;
          const raf = window.requestAnimationFrame ?? ((cb) => setTimeout(cb, 16));
          statusFrame = raf(() => {
            statusFrame = 0;
            applyStatuses();
          });
        }

        /** Right-click menu action: greet the session as unread. */
        function markUnread(id) {
          if (typeof id !== 'string' || id === '') return;
          errorSessions.delete(id);
          manualUnread.add(id);
          writeUnreadSet();
          scheduleStatuses();
          bump();
        }

        function markRead(id) {
          const had = manualUnread.delete(id);
          if (errorSessions.has(id)) acknowledgeErrorNodes(id);
          const hadError = errorSessions.delete(id);
          clearAwayOnHost(id);
          if (had) writeUnreadSet();
          if (had || hadError) {
            scheduleStatuses();
            bump();
          }
        }

        /* uiSession publishes running / pending-interaction / completion-unread
           facts; the rows themselves only carry data-row-key, so this layer
           paints them. */
        ctx.effect(() => {
          let sessionStatus = null;
          // DSH 0.3 / Cordis 4.2 requires injecting uiSession.sessionStatus before
          // reading the nested service; it is also reachable through ctx.get().
          try {
            sessionStatus = ctx.uiSession?.sessionStatus ?? null;
          } catch (error) {
            sessionStatus = null;
          }
          if (sessionStatus === null || sessionStatus === undefined) {
            try {
              sessionStatus = ctx.get('uiSession.sessionStatus') ?? null;
            } catch (error) {
              sessionStatus = null;
            }
          }
          if (sessionStatus === null || sessionStatus === undefined) return () => {};
          statusService = sessionStatus;
          const publish = () => {
            const next = sessionStatus.getSnapshot();
            observePanelState();
            // DSH's automatic read acknowledgement considers the retained
            // main-view binding "viewed" even when a global panel replaced the
            // Conversation. A run that finishes in that state must remain
            // completed-unread; mark it in the Host reading table. The Host
            // preserves `manualUnread` when its own acknowledgement arrives.
            if (panelIsActive()) {
              for (const [id, status] of next) {
                const before = statusSnapshot.get(id);
                if (before !== undefined && before.running === true && status.running === false) {
                  awayCompleted.add(id);
                  try {
                    void sessionStatus.mark(id, true).catch(() => {});
                  } catch (error) {
                    /* reading state unavailable; the status layer still paints */
                  }
                }
              }
            }
            statusSnapshot = next;
            scheduleStatuses();
          };
          publish();
          const off = sessionStatus.subscribe(publish);
          return () => {
            statusService = null;
            window.clearTimeout(awayClearTimer);
            try {
              off();
            } catch (error) {
              /* already released */
            }
          };
        }, 'color-style: session status subscription');

        /* A global core panel (Plugins, Todo, Browser, …) keeps the session's
           main-view binding retained. Follow that selection so returning to the
           Conversation clears the away-completion reminder for the shown session. */
        ctx.effect(() => {
          let off = () => {};
          try {
            const layout = ctx.get('layout') ?? ctx.layout;
            if (layout?.panelInfo?.subscribe) {
              off = layout.panelInfo.subscribe(() => {
                observePanelState();
                scheduleStatuses();
              });
            }
          } catch (error) {
            off = () => {};
          }
          observePanelState();
          return () => {
            try {
              off();
            } catch (error) {
              /* already released */
            }
          };
        }, 'color-style: main panel visibility');

        /* rows are re-rendered by the host; repaint after each render batch */
        ctx.effect(() => {
          let observer = null;
          try {
            observer = new window.MutationObserver(() => scheduleStatuses());
            observer.observe(document.body, { childList: true, subtree: true });
          } catch (error) {
            observer = null;
          }
          return () => {
            if (observer !== null) observer.disconnect();
          };
        }, 'color-style: session row observer');

        /* opening a session marks it read; the row buttons keep their own clicks */
        ctx.effect(() => {
          const onClick = (event) => {
            const target = event.target instanceof window.Element ? event.target : null;
            if (target === null) return;
            if (target.closest('button,[class*="_iconButton"],[class*="_rowActions"],[class*="_rowQuickActions"],[class*="_sessionOverflowButton"]')) return;
            const row = target.closest('[data-row-key^="session:"]');
            if (row === null) return;
            markRead((row.getAttribute('data-row-key') ?? '').slice('session:'.length));
          };
          document.addEventListener('click', onClick, true);
          return () => document.removeEventListener('click', onClick, true);
        }, 'color-style: session read click');

        /* transcript turn errors paint the owning session red */
        ctx.effect(() => {
          const scan = () => {
            let errorRows;
            try {
              errorRows = document.querySelectorAll('[class*="_turnErrorRow"]');
            } catch (error) {
              return;
            }
            if (errorRows.length === 0) return;
            const bySession = new Map();
            for (const node of errorRows) {
              const host = node.closest('[data-conversation-session]');
              const id = host?.getAttribute('data-conversation-session') ?? '';
              if (id === '') continue;
              const list = bySession.get(id);
              if (list === undefined) bySession.set(id, [node]);
              else list.push(node);
            }
            const activeSession = activeSessionId();
            for (const [id] of bySession) {
              // The reader is looking at this transcript now; a historical
              // error (or one that just appeared) must not stay red.
              if (id === activeSession) {
                acknowledgeErrorNodes(id);
                errorSessions.delete(id);
                continue;
              }
              // The same transcript error that was on screen when the reader
              // opened the session must not re-raise the red state; a changed
              // signature (a new error row/content) may.
              if (acknowledgedErrorSignatures.get(id) === errorSignatureFor(errorRows, id)) continue;
              if (!errorSessions.has(id)) {
                errorSessions.add(id);
                scheduleStatuses();
              }
            }
          };
          scan();
          let observer = null;
          try {
            observer = new window.MutationObserver(scan);
            observer.observe(document.body, { childList: true, subtree: true });
          } catch (error) {
            observer = null;
          }
          return () => {
            if (observer !== null) observer.disconnect();
          };
        }, 'color-style: turn error observer');

        /* right-click menu: mark a session unread */
        ctx.effect(() => {
          const menus = (() => {
            try {
              return ctx.get('contextMenus');
            } catch (error) {
              return null;
            }
          })();
          if (menus === null || menus === undefined) return () => {};
          return menus.register({
            id: 'color-style.mark-unread',
            target: 'session',
            order: 550,
            resolve: (target) => [
              {
                id: 'mark-unread',
                label: locale.bind(LOCALE_NS)('menu.markUnread'),
                /* the host activates items with run() and no arguments, so the
                   session id must be captured here, in the closure */
                run: () => markUnread(target?.sessionId),
              },
            ],
          });
        }, 'color-style: session menu item');

        /* The palette owns the Appearance mode. When the preference moves away
           from the active palette (a durable-settings echo, a rejected write,
           a reload), reassert it instead of losing the scheme; a bounded
           counter stops the loop if the Host keeps refusing the write. */
        ctx.on('theme/change', (snapshot) => {
          const snap = snapshot !== undefined && snapshot !== null ? snapshot : theme.getTheme();
          if (!writing && activeId !== null) {
            const palette = paletteById(activeId);
            if (palette !== null && snap.preference !== palette.scheme) {
              if (reasserts < 5) {
                reasserts += 1;
                applyPalette(activeId);
              } else if (reasserts === 5) {
                reasserts += 1;
                console.warn(
                  '[dsh-color-style] 外观模式跟随已停止（设置写入被反复拒绝），仅保留配色令牌层。',
                );
              }
            }
          }
          bump();
        });

        ctx.effect(
          () => () => {
            dropPalette();
            for (const id of [STYLE_NODE_ID, UI_STYLE_NODE_ID, STATUS_NODE_ID, USER_MESSAGE_STYLE_NODE_ID]) {
              const node = document.getElementById(id);
              if (node !== null) node.remove();
            }
          },
          'color-style: release palette layers and sheets',
        );

        ensureStyleNode(UI_STYLE_NODE_ID).textContent = UI_STYLE_TEXT;
        refreshStatusSheet();
        refreshUserMessageSheet();
        scheduleStatuses();

        migrateLegacyStorage();
        const stored = readStored();
        if (stored !== null && paletteById(stored) !== null) applyPalette(stored);

        /* ---------------------------------------------------------------- */
        /* settings page                                                    */
        /* ---------------------------------------------------------------- */

        /** Navigation icon; currentColor keeps it on the palette's own ink. */
        function SectionIcon({ size }) {
          const px = typeof size === 'number' ? size : 16;
          return h(
            'svg',
            {
              width: px,
              height: px,
              viewBox: '0 0 24 24',
              fill: 'none',
              stroke: 'currentColor',
              strokeWidth: 1.6,
              strokeLinecap: 'round',
              strokeLinejoin: 'round',
              'aria-hidden': true,
            },
            h('path', {
              d: 'M12 3a9 9 0 1 0 0 18h.6a2.4 2.4 0 0 0 1.7-4.1c-.6-.6-.9-1.4-.9-2.2a2.4 2.4 0 0 1 2.4-2.4H18A3 3 0 0 0 21 9.3 9 9 0 0 0 12 3Z',
            }),
            h('circle', { cx: 7.5, cy: 10.5, r: 1, fill: 'currentColor', stroke: 'none' }),
            h('circle', { cx: 12, cy: 7.5, r: 1, fill: 'currentColor', stroke: 'none' }),
            h('circle', { cx: 16.5, cy: 10.5, r: 1, fill: 'currentColor', stroke: 'none' }),
          );
        }

        /** One scope switch row: title, description, and the switch itself. */
        function ScopeRow({ title, desc, on, onToggle }) {
          return h(
            'div',
            { className: 'dcs-switchrow' },
            h(
              'div',
              { className: 'dcs-switchtext' },
              h('div', { className: 'dcs-switchtitle' }, title),
              h('div', { className: 'dcs-switchdesc' }, desc),
            ),
            h(
              'button',
              {
                type: 'button',
                role: 'switch',
                'aria-checked': on,
                'aria-label': title,
                className: 'dcs-switch',
                onClick: onToggle,
              },
              h('span', { className: 'dcs-knob' }),
            ),
          );
        }

        /** One colour picker row for a session state. */
        function StatusColorRow({ label, value, onPick }) {
          return h(
            'label',
            { className: 'dcs-colorrow' },
            h('span', { className: 'dcs-colorlabel' }, label),
            h('input', {
              type: 'color',
              className: 'dcs-color',
              value,
              'aria-label': label,
              onInput: (event) => onPick(event.target.value, false),
              onChange: (event) => onPick(event.target.value, true),
            }),
            h('span', { className: 'dcs-colorvalue' }, value),
          );
        }

        /** One free colour row for the user message bubbles (background / text). */
        function UserMessageColorRow({ label, value, fallback, followLabel, onPick, onFollow }) {
          const following = value === '';
          const effective = following ? fallback : value;
          /* Local draft so a half-typed value like "#86" survives until it is a
             complete hex colour; the applied value still drives the swatch. */
          const [draft, setDraft] = React.useState(effective);
          React.useEffect(() => {
            setDraft(effective);
          }, [effective]);
          const commit = (next) => {
            const normalized = normalizeColor(next);
            if (normalized !== '') onPick(normalized, true);
          };
          return h(
            'div',
            { className: 'dcs-colorrow' },
            h('span', { className: 'dcs-colorlabel' }, label),
            h('input', {
              type: 'color',
              className: 'dcs-color',
              value: effective,
              'aria-label': label,
              onInput: (event) => onPick(event.target.value, false),
              onChange: (event) => onPick(event.target.value, true),
            }),
            h('input', {
              type: 'text',
              className: 'dcs-hex',
              value: draft,
              spellCheck: false,
              autoComplete: 'off',
              placeholder: '#rrggbb',
              'aria-label': label + ' HEX',
              onChange: (event) => {
                const next = event.target.value;
                setDraft(next);
                commit(next);
              },
              onBlur: () => setDraft(effective),
              onKeyDown: (event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                commit(event.currentTarget.value);
                event.currentTarget.blur();
              },
            }),
            h(
              'button',
              {
                type: 'button',
                className: 'dcs-follow',
                disabled: following,
                onClick: () => onFollow(),
              },
              followLabel,
            ),
          );
        }

        function ColorStylePage() {
          const [, force] = React.useState(0);
          React.useEffect(() => {
            const waiter = () => force((value) => value + 1);
            waiters.add(waiter);
            const offLocale = locale.subscribe(waiter);
            return () => {
              waiters.delete(waiter);
              offLocale();
            };
          }, []);

          const t = locale.bind(LOCALE_NS);
          const selected = activeId;
          const selectedPalette = selected === null ? null : paletteById(selected);

          return h(
            'div',
            { className: 'dcs-page' },
            h(
              'div',
              { className: 'dcs-page-head' },
              h('div', { className: 'dcs-page-title' }, t('title')),
              h('div', { className: 'dcs-page-desc' }, t('description')),
            ),
            h(
              'div',
              { className: 'dcs-grid', role: 'group', 'aria-label': t('title') },
              orderedPalettes().map((palette) =>
                h(
                  'button',
                  {
                    key: palette.id,
                    type: 'button',
                    className: 'dcs-card',
                    'aria-pressed': selected === palette.id,
                    title: t('scheme.' + palette.id),
                    onClick: () => selectPalette(palette.id),
                  },
                  h(
                    'span',
                    {
                      className: 'dcs-preview',
                      style: { background: palette.bg, borderColor: palette.border },
                    },
                    h(
                      'span',
                      { className: 'dcs-preview-strong', style: { color: palette.heading } },
                      'Aa',
                    ),
                    h(
                      'span',
                      { className: 'dcs-preview-stack' },
                      h(
                        'span',
                        { className: 'dcs-dots' },
                        [palette.accent, palette.link, palette.string, palette.fn, palette.control].map(
                          (colour, index) =>
                            h('span', {
                              key: String(index),
                              className: 'dcs-dot',
                              style: { background: colour },
                            }),
                        ),
                      ),
                      h('span', {
                        className: 'dcs-preview-line',
                        style: { width: 34, background: palette.codeBg, border: '.5px solid ' + palette.border },
                      }),
                    ),
                  ),
                  h(
                    'span',
                    { className: 'dcs-name' },
                    h('span', null, t('scheme.' + palette.id)),
                    h('span', { className: 'dcs-tag' }, t(palette.scheme)),
                  ),
                ),
              ),
            ),
            h(
              'div',
              { className: 'dcs-scopes' },
              h(ScopeRow, {
                key: 'brand',
                title: t('scope.brand.title'),
                desc: t('scope.brand.desc'),
                on: brandScope,
                onToggle: () => toggleScope('brand'),
              }),
              h(ScopeRow, {
                key: 'chrome',
                title: t('scope.chrome.title'),
                desc: t('scope.chrome.desc'),
                on: chromeScope,
                onToggle: () => toggleScope('chrome'),
              }),
            ),
            h(
              'div',
              { className: 'dcs-status-head' },
              h('div', { className: 'dcs-status-title' }, t('status.title')),
              h('div', { className: 'dcs-status-desc' }, t('status.desc')),
            ),
            h(
              'div',
              { className: 'dcs-colors' },
              h(StatusColorRow, {
                key: 'working',
                label: t('status.working'),
                value: statusColors.working,
                onPick: (value, finish) => {
                  statusColors.working = value;
                  writeStatusColors();
                  refreshStatusSheet();
                  if (finish) bump();
                },
              }),
              h(StatusColorRow, {
                key: 'completed',
                label: t('status.completed'),
                value: statusColors.completed,
                onPick: (value, finish) => {
                  statusColors.completed = value;
                  writeStatusColors();
                  refreshStatusSheet();
                  if (finish) bump();
                },
              }),
              h(StatusColorRow, {
                key: 'attention',
                label: t('status.attention'),
                value: statusColors.attention,
                onPick: (value, finish) => {
                  statusColors.attention = value;
                  writeStatusColors();
                  refreshStatusSheet();
                  if (finish) bump();
                },
              }),
              h(StatusColorRow, {
                key: 'error',
                label: t('status.error'),
                value: statusColors.error,
                onPick: (value, finish) => {
                  statusColors.error = value;
                  writeStatusColors();
                  refreshStatusSheet();
                  if (finish) bump();
                },
              }),
              h(
                'label',
                { className: 'dcs-colorrow' },
                h('span', { className: 'dcs-colorlabel' }, t('status.alpha')),
                h('input', {
                  type: 'range',
                  className: 'dcs-alpha',
                  min: 8,
                  max: 60,
                  step: 2,
                  value: statusAlpha,
                  onChange: (event) => {
                    statusAlpha = Number(event.target.value);
                    writeStatusAlpha();
                    refreshStatusSheet();
                    bump();
                  },
                }),
                h('span', { className: 'dcs-colorvalue' }, statusAlpha + '%'),
              ),
              h(
                'label',
                { className: 'dcs-colorrow' },
                h('span', { className: 'dcs-colorlabel' }, t('status.speed')),
                h('input', {
                  type: 'range',
                  className: 'dcs-alpha',
                  min: 1,
                  max: 6,
                  step: 0.5,
                  value: statusSpeed,
                  onChange: (event) => {
                    statusSpeed = Number(event.target.value);
                    writeStatusSpeed();
                    refreshStatusSheet();
                    bump();
                  },
                }),
                h('span', { className: 'dcs-colorvalue' }, statusSpeed + 's'),
              ),
            ),
            h(
              'div',
              { className: 'dcs-status-head' },
              h('div', { className: 'dcs-status-title' }, t('userMessage.title')),
              h('div', { className: 'dcs-status-desc' }, t('userMessage.desc')),
            ),
            h(
              'div',
              { className: 'dcs-colors' },
              h(UserMessageColorRow, {
                key: 'bg',
                label: t('userMessage.bg'),
                value: userMessageColors.bg,
                fallback: (selectedPalette && selectedPalette.bg) || '#ffffff',
                followLabel: t('userMessage.follow'),
                onPick: (value, finish) => {
                  userMessageColors.bg = normalizeColor(value);
                  writeUserMessageColors(userMessageColors);
                  refreshUserMessageSheet();
                  if (finish) bump();
                },
                onFollow: () => {
                  userMessageColors.bg = '';
                  writeUserMessageColors(userMessageColors);
                  refreshUserMessageSheet();
                  bump();
                },
              }),
              h(UserMessageColorRow, {
                key: 'text',
                label: t('userMessage.text'),
                value: userMessageColors.text,
                fallback: (selectedPalette && selectedPalette.text) || '#000000',
                followLabel: t('userMessage.follow'),
                onPick: (value, finish) => {
                  userMessageColors.text = normalizeColor(value);
                  writeUserMessageColors(userMessageColors);
                  refreshUserMessageSheet();
                  if (finish) bump();
                },
                onFollow: () => {
                  userMessageColors.text = '';
                  writeUserMessageColors(userMessageColors);
                  refreshUserMessageSheet();
                  bump();
                },
              }),
            ),
            selected === null
              ? null
              : h(
                  'button',
                  {
                    type: 'button',
                    className: 'dcs-reset',
                    onClick: () => clearPalette(),
                  },
                  t('reset'),
                ),
          );
        }

        ctx.slots.inject('settings.section.icon', () =>
          ctx.slots.register(
            {
              name: 'settings.section.icon',
              id: 'color-style',
            },
            SectionIcon,
          ),
        );

        ctx.slots.inject('settings.section', () =>
          ctx.slots.register(
            {
              name: 'settings.section',
              id: 'color-style',
              order: 30,
              label: () => {
                const t = locale.bind(LOCALE_NS);
                return t('nav');
              },
              locale: LOCALE_NS,
              inject: () => ({}),
            },
            ColorStylePage,
          ),
        );
      },
    };
  },
});
