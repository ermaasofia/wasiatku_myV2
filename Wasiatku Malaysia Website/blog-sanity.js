(() => {
  const PROJECT_ID = "nnoxsy2j";
  const DATASET = "production";
  const API_VERSION = "2025-01-01";
  const DEFAULT_SLUGS = {
    ms: "wasiat-digital-rm280-smartwills-sasar-30-000-pengguna-dan-12-negara-asia-pasifik",
    en: "smartwills-wasiatku-officially-launches-in-malaysia-strengthening-islamic-estate-planning-with-p",
  };
  const script = document.currentScript;
  const requestedLanguage = script?.dataset.blogLanguage || "en";
  const assetPrefix = "/";
  const articlePage = requestedLanguage === "en" ? "/en/blog-article/" : "/blog-article/";

  const queryUrl = (query, params = {}) => {
    const search = new URLSearchParams({ query });
    Object.entries(params).forEach(([key, value]) => {
      search.set(`$${key}`, JSON.stringify(value));
    });

    return `https://${PROJECT_ID}.api.sanity.io/v${API_VERSION}/data/query/${DATASET}?${search.toString()}`;
  };

  const fetchSanity = async (query, params) => {
    const response = await fetch(queryUrl(query, params), { credentials: "omit" });

    if (!response.ok) {
      throw new Error(`Sanity request failed with ${response.status}`);
    }

    const payload = await response.json();
    return payload.result;
  };

  const postsQuery = `*[
    _type == "blogPost" &&
    defined(slug.current) &&
    (!defined(language) || language == $language)
  ] | order(publishedAt desc, coalesce(sortOrder, 9999) asc) {
    title,
    "slug": slug.current,
    category,
    publishedAt,
    excerpt,
    hiddenUntilLoadMore,
    fallbackImage,
    altText,
    mainImage{asset->{url}}
  }`;

  const articleQuery = `*[
    _type == "blogPost" &&
    slug.current == $slug &&
    (!defined(language) || language == $language)
  ][0] {
    title,
    "slug": slug.current,
    category,
    publishedAt,
    excerpt,
    fallbackImage,
    altText,
    seoTitle,
    seoDescription,
    body[]{
      ...,
      _type == "articleImage" => {
        ...,
        "imageUrl": image.asset->url
      },
      _type == "image" => {
        ...,
        "imageUrl": asset->url
      },
      _type == "table" => {
        ...,
        rows[]{..., cells[]}
      }
    },
    mainImage{asset->{url}}
  }`;

  const escapeHtml = (value = "") =>
    String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const formatDate = (dateValue) => {
    if (!dateValue) return "";

    return new Intl.DateTimeFormat("en", {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(new Date(dateValue));
  };

  const imageUrl = (post) => {
    if (post?.mainImage?.asset?.url) return post.mainImage.asset.url;

    const fallback = post?.fallbackImage || "Asset/Home_Images/Hero_1_bg.jpeg";
    return `${assetPrefix}${fallback.replace(/^\.\.\//, "").replace(/^\//, "")}`;
  };

  const cardHtml = (post, index = 0, forceVisible = false) => {
    const title = escapeHtml(post.title || "Untitled article");
    const category = escapeHtml(post.category || "Article");
    const href = `${articlePage}?slug=${encodeURIComponent(post.slug || DEFAULT_SLUGS[requestedLanguage] || DEFAULT_SLUGS.en)}`;
    const hidden = !forceVisible && (post.hiddenUntilLoadMore || index >= 6) ? " hidden" : "";

    return `
      <article class="blog-card" data-blog-card${hidden}>
        <a class="blog-card__image-link" href="${href}" aria-label="Read ${title}">
          <img src="${escapeHtml(imageUrl(post))}" alt="${escapeHtml(post.altText || title)}" />
        </a>
        <div class="blog-card__meta">
          <span>${category}</span>
          <span aria-hidden="true">•</span>
          <time datetime="${escapeHtml((post.publishedAt || "").slice(0, 10))}">${escapeHtml(formatDate(post.publishedAt))}</time>
        </div>
        <h2><a href="${href}">${title}</a></h2>
      </article>
    `;
  };

  const setupLoadMore = () => {
    const loadMore = document.querySelector("[data-blog-load-more]");
    const cards = Array.from(document.querySelectorAll("[data-blog-card]"));

    if (!loadMore) return;

    loadMore.hidden = !cards.some((card) => card.hidden);
    loadMore.onclick = () => {
      const hiddenCards = cards.filter((card) => card.hidden);
      hiddenCards.slice(0, 3).forEach((card) => {
        card.hidden = false;
      });
      loadMore.hidden = !cards.some((card) => card.hidden);
    };
  };

  const getPosts = async (language) => {
    let posts = await fetchSanity(postsQuery, { language });

    if ((!posts || posts.length === 0) && language !== "en") {
      posts = await fetchSanity(postsQuery, { language: "en" });
    }

    return posts || [];
  };

  const renderListing = async () => {
    const grid = document.querySelector("[data-blog-grid]");
    if (!grid) return;

    const posts = await getPosts(requestedLanguage);
    if (!posts.length) return;

    grid.innerHTML = posts.map((post, index) => cardHtml(post, index)).join("");
    setupLoadMore();
  };

  const plainText = (block) =>
    (block.children || [])
      .map((child) => child.text || "")
      .join("")
      .trim();

  const portableTextHtml = (blocks = []) => {
    let leadUsed = false;

    return blocks
      .map((block) => {
        if (block._type === "articleImage" || block._type === "image") {
          if (!block.imageUrl) return "";

          const alt = escapeHtml(block.alt || "Article image");
          const caption = block.caption
            ? `<figcaption>${escapeHtml(block.caption)}</figcaption>`
            : "";

          return `<figure class="blog-article__inline-image"><img src="${escapeHtml(block.imageUrl)}" alt="${alt}" loading="lazy" />${caption}</figure>`;
        }

        if (block._type === "table") {
          const rows = Array.isArray(block.rows) ? block.rows : [];
          if (!rows.length) return "";

          const headerRows = Math.max(0, Math.min(Number(block.headerRows) || 0, rows.length));
          const cellHtml = (cell) => {
            if (Array.isArray(cell?.value)) {
              return cell.value
                .map((cellBlock) => {
                  const cellText = escapeHtml(plainText(cellBlock));
                  return cellText ? `<div>${cellText}</div>` : "";
                })
                .join("");
            }

            return escapeHtml(cell || "");
          };
          const renderRow = (row, tag) => {
            const cells = Array.isArray(row?.cells) ? row.cells : [];
            return `<tr>${cells.map((cell) => `<${tag}>${cellHtml(cell)}</${tag}>`).join("")}</tr>`;
          };
          const head = headerRows
            ? `<thead>${rows.slice(0, headerRows).map((row) => renderRow(row, "th")).join("")}</thead>`
            : "";
          const bodyRows = rows.slice(headerRows);
          const body = bodyRows.length
            ? `<tbody>${bodyRows.map((row) => renderRow(row, "td")).join("")}</tbody>`
            : "";

          return `<div class="blog-article__table-wrap"><table>${head}${body}</table></div>`;
        }

        const text = escapeHtml(plainText(block));
        if (!text) return "";

        if (block.style === "h2") {
          return `<h2>${text}</h2>`;
        }

        if (!leadUsed) {
          leadUsed = true;
          return `<p class="blog-article__lead">${text}</p>`;
        }

        return `<p>${text}</p>`;
      })
      .join("");
  };

  const updateMetaTag = (selector, content) => {
    if (!content) return;

    const tag = document.querySelector(selector);
    if (tag) tag.setAttribute("content", content);
  };

  const renderArticle = async () => {
    const article = document.querySelector(".blog-article");
    if (!article) return;

    const slug = new URLSearchParams(window.location.search).get("slug") || DEFAULT_SLUGS[requestedLanguage] || DEFAULT_SLUGS.en;
    let post = await fetchSanity(articleQuery, { slug, language: requestedLanguage });

    if (!post && requestedLanguage !== "en") {
      post = await fetchSanity(articleQuery, { slug, language: "en" });
    }

    if (!post) return;

    const category = article.querySelector(".blog-article__category");
    const title = article.querySelector("#articleTitle");
    const time = article.querySelector("time");
    const heroImage = article.querySelector(".blog-article__hero img");
    const content = article.querySelector(".blog-article__content");

    if (category) category.textContent = post.category || "Article";
    if (title) title.textContent = post.title || "Untitled article";
    if (time && post.publishedAt) {
      time.setAttribute("datetime", post.publishedAt.slice(0, 10));
      time.textContent = formatDate(post.publishedAt);
    }
    if (heroImage) {
      heroImage.src = imageUrl(post);
      heroImage.alt = post.altText || post.title || "";
    }
    if (content && Array.isArray(post.body) && post.body.length) {
      content.innerHTML = portableTextHtml(post.body);
    }

    document.title = post.seoTitle || post.title || document.title;
    updateMetaTag('meta[name="description"]', post.seoDescription || post.excerpt);
    updateMetaTag('meta[property="og:title"]', post.seoTitle || post.title);
    updateMetaTag('meta[property="og:description"]', post.seoDescription || post.excerpt);
    const canonical = document.querySelector('link[rel="canonical"]');
    if (canonical) {
      canonical.href = `${window.location.origin}${articlePage}?slug=${encodeURIComponent(post.slug || slug)}`;
    }

    const readMoreGrid = document.querySelector(".article-read-more__grid");
    if (readMoreGrid) {
      const posts = (await getPosts(requestedLanguage)).filter((item) => item.slug !== post.slug);
      if (posts.length) {
        readMoreGrid.innerHTML = posts.slice(0, 2).map((item) => cardHtml(item, 0, true)).join("");
      }
    }
  };

  const init = async () => {
    try {
      await Promise.all([renderListing(), renderArticle()]);
    } catch (error) {
      console.warn("Sanity blog content unavailable, keeping static fallback.", error);
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
