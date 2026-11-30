/* Единый контент сайта по умолчанию. Используется для инициализации БД и восстановления. */
export const DEFAULT_CONTENT = {
  schemaVersion: 2,
  brand: {
    name: "BRAND",
    logoMark: "B",
    email: "hello@brand.ru",
    phone: "+7 (495) 000-00-00",
    address: "г. Москва, ул. Примерная, д. 1",
    hours: "Пн–Пт 9:00–18:00",
    description: "Натуральные продукты питания с заботой о здоровье и вкусе.",
    copyright: "© {year} {brand}. Все права защищены."
  },
  links: {
    ozon: "https://ozon.ru",
    wildberries: "https://wildberries.ru",
    yandex: "https://market.yandex.ru",
    vk: "https://vk.com",
    tg: "https://t.me",
    wa: "https://wa.me"
  },
  map: { lat: 55.745, lng: 37.5875, zoom: 15 },
  pages: [
    { id: "home", path: "index.html", title: "Главная", navLabel: "Главная", heading: "", subtitle: "", metaTitle: "BRAND | Натуральные продукты питания", metaDescription: "Натуральные продукты питания с заботой о здоровье и вкусе. Ассортимент, рецепты, где купить, история бренда.", status: "published", inNav: true, sort: 1 },
    { id: "products", path: "products.html", title: "Продукция", navLabel: "Продукция", heading: "Продукция", subtitle: "Натуральные продукты, собранные в удобные линейки по группам товаров.", metaTitle: "Продукция | Каталог бренда BRAND", metaDescription: "Каталог натуральных продуктов бренда. Линейки, группы товаров и детальное описание каждого продукта.", status: "published", inNav: true, sort: 2 },
    { id: "about", path: "about.html", title: "О бренде", navLabel: "О бренде", heading: "О бренде", subtitle: "История, философия и стандарты качества, за которые мы отвечаем.", metaTitle: "О бренде | История, качество, стандарты", metaDescription: "История бренда BRAND, преимущества продукции, стандарты качества и производство натуральных продуктов питания.", status: "published", inNav: true, sort: 3 },
    { id: "recipes", path: "recipes.html", title: "Рецепты", navLabel: "Рецепты", heading: "Рецепты", subtitle: "Простые и вкусные блюда с натуральными продуктами нашего бренда.", metaTitle: "Рецепты | Блюда с продуктами бренда", metaDescription: "Рецепты блюд с натуральными продуктами бренда. Простые и вкусные идеи для всей семьи.", status: "published", inNav: true, sort: 4 },
    { id: "where", path: "index.html#where", title: "Где купить", navLabel: "Где купить", heading: "", subtitle: "", metaTitle: "", metaDescription: "", status: "published", inNav: true, sort: 5 },
    { id: "contacts", path: "contacts.html", title: "Контакты", navLabel: "Контакты", heading: "Контакты", subtitle: "Свяжитесь с нами любым удобным способом.", metaTitle: "Контакты | Связаться с брендом", metaDescription: "Контактная информация бренда: телефон, email, адрес, форма обратной связи.", status: "published", inNav: true, sort: 6 },
    { id: "product-detail", path: "product-detail.html", title: "Продукт", navLabel: "Продукт", heading: "Продукт", subtitle: "Подробная информация, состав и рецепт приготовления.", metaTitle: "Продукт | Каталог бренда BRAND", metaDescription: "Подробная информация о продукте бренда BRAND. Состав, рецепт и способ приготовления.", status: "published", inNav: false, sort: 7 },
    { id: "recipe-detail", path: "recipe-detail.html", title: "Рецепт", navLabel: "Рецепт", heading: "Рецепт", subtitle: "История рецепта, ингредиенты и видео приготовления.", metaTitle: "Рецепт | Блюда с продуктами бренда BRAND", metaDescription: "Рецепт блюда с натуральными продуктами бренда. История рецепта, ингредиенты и видео приготовления.", status: "published", inNav: false, sort: 8 }
  ],
  hero: {
    kicker: "Натуральные продукты питания",
    titleBefore: "Вкус, в который ",
    titleHighlight: "верится",
    titleAfter: "",
    text: "Натуральный состав, ответственное производство и забота на каждом этапе — от поля до вашего стола.",
    image: "assets/img/hero-pack.svg",
    imageAlt: "Упаковка продукции бренда BRAND",
    badgeTitle: "100% натурально",
    badgeSubtitle: "без консервантов",
    primaryLabel: "Каталог продукции",
    primaryHref: "products.html",
    secondaryLabel: "О бренде",
    secondaryHref: "about.html"
  },
  stats: [
    { value: 15, suffix: "", label: "лет на рынке" },
    { value: 500, suffix: "", label: "продуктов в ассортименте" },
    { value: 1000, suffix: "", label: "точек продаж" },
    { value: 98, suffix: "%", label: "натуральных ингредиентов" }
  ],
  about: {
    kicker: "О бренде",
    title: "Забота в каждом продукте",
    text: "Мы создаём натуральные продукты питания, в которые можно верить. Собственное производство, прямые поставки от фермеров и контроль качества на каждом этапе.",
    image: "assets/img/about-img.svg",
    imageAlt: "Производство бренда BRAND",
    cards: [
      { icon: "🌿", title: "Натуральный состав", desc: "Без консервантов и усилителей вкуса. Только качественные ингредиенты." },
      { icon: "🏭", title: "Собственное производство", desc: "Контроль качества на каждом этапе — от поля до полки магазина." },
      { icon: "🤝", title: "Партнёрство с фермерами", desc: "Прямые поставки от проверенных хозяйств без посредников." },
      { icon: "📦", title: "Экологичная упаковка", desc: "Перерабатываемые материалы и бережное отношение к природе." }
    ]
  },
  sections: {
    products: { kicker: "Наша продукция", title: "Популярные продукты", subtitle: "Лучшие позиции из каждой линейки бренда." },
    recipes: { kicker: "Рецепты", title: "Рецепты с нашими продуктами", subtitle: "Простые и вкусные идеи для всей семьи." },
    news: { kicker: "Новости бренда", title: "Что нового", subtitle: "Последние обновления бренда и полезные материалы." },
    where: { kicker: "Где купить", title: "Где купить", subtitle: "Наши продукты доступны в крупных розничных сетях и на торговых площадках.", image: "assets/img/where-img.svg", imageAlt: "Где купить продукцию BRAND" }
  },
  productsLines: [
    {
      id: "dairy", title: "Молочная линейка", subtitle: "Свежие молочные продукты", filterLabel: "Молочная", image: "assets/img/line-dairy.svg", published: true,
      products: [
        { id: "p1", name: "Натуральный йогурт", weight: "150 г", price: "89 ₽", desc: "Без сахара и консервантов, с живыми культурами.", features: ["Биоферменты", "Без сахара", "Натуральный состав"], recipeId: "r1", image: "assets/img/product-p1.svg", isNew: true, featured: true, published: true },
        { id: "p2", name: "Кефир биолакт", weight: "930 мл", price: "79 ₽", desc: "Традиционный рецепт, полезные бактерии для пищеварения.", features: ["Для пищеварения", "Натуральный состав"], recipeId: "r1", image: "assets/img/product-p2.svg", isNew: false, featured: true, published: true },
        { id: "p3", name: "Творог нежный", weight: "200 г", price: "119 ₽", desc: "Высокое содержание белка и кальция.", features: ["Белок", "Кальций"], recipeId: "r1", image: "assets/img/product-p3.svg", isNew: false, featured: false, published: true }
      ]
    },
    {
      id: "bakery", title: "Хлебопекарная линейка", subtitle: "Свежая выпечка каждый день", filterLabel: "Хлебопекарная", image: "assets/img/line-bakery.svg", published: true,
      products: [
        { id: "p4", name: "Житный хлеб", weight: "400 г", price: "59 ₽", desc: "На закваске, без дрожжей, с цельнозерновой мукой.", features: ["На закваске", "Цельнозерновой"], recipeId: "r2", image: "assets/img/product-p4.svg", isNew: true, featured: true, published: true },
        { id: "p5", name: "Батон нарезной", weight: "350 г", price: "45 ₽", desc: "Мягкая мякоть, хрустящая корочка.", features: ["Мягкая мякоть"], recipeId: "r2", image: "assets/img/product-p5.svg", isNew: false, featured: true, published: true },
        { id: "p6", name: "Круассан с маслом", weight: "80 г", price: "65 ₽", desc: "Слоёное тесто, сливочная начинка.", features: ["Слоёное тесто"], recipeId: "r2", image: "assets/img/product-p6.svg", isNew: false, featured: false, published: true }
      ]
    },
    {
      id: "snacks", title: "Полезные закуски", subtitle: "Перекус без вреда для здоровья", filterLabel: "Закуски", image: "assets/img/line-snacks.svg", published: true,
      products: [
        { id: "p7", name: "Ореховый микс", weight: "100 г", price: "149 ₽", desc: "Смесь орехов и сухофруктов без добавления сахара.", features: ["Без сахара", "Энергетический"], recipeId: "r3", image: "assets/img/product-p7.svg", isNew: true, featured: true, published: true },
        { id: "p8", name: "Чипсы из капусты кейл", weight: "40 г", price: "89 ₽", desc: "Запечённые листья кейл с морской солью.", features: ["Запечённые", "Низкокалорийные"], recipeId: "r3", image: "assets/img/product-p8.svg", isNew: false, featured: true, published: true },
        { id: "p9", name: "Батончик фруктовый", weight: "35 г", price: "49 ₽", desc: "Фрукты и орехи в натуральной глазури.", features: ["Фрукты и орехи"], recipeId: "r3", image: "assets/img/product-p9.svg", isNew: false, featured: false, published: true }
      ]
    }
  ],
  recipes: [
    {
      id: "r1", title: "Завтрак с йогуртом и фруктами", image: "assets/img/recipe-r1.svg", time: "10 мин", difficulty: "Лёгко",
      desc: "Свежий йогурт с сезонными фруктами и мюсли — идеальное начало дня.",
      products: ["Натуральный йогурт"],
      story: "Йогурт с фруктами стал любимым завтраком тысячи семей. Мы придумали этот рецепт, чтобы сочетать пользу живых культур и свежесть сезонных фруктов в одном блюде.",
      video: "https://www.youtube.com/embed/dQw4w9WgXcQ",
      ingredients: ["Натуральный йогурт 150 г", "Сезонные фрукты 100 г", "Мюсли 30 г", "Мёд по вкусу"],
      published: true
    },
    {
      id: "r2", title: "Тосты с цельнозерновым хлебом", image: "assets/img/recipe-r2.svg", time: "15 мин", difficulty: "Лёгко",
      desc: "Хрустящий житный хлеб с авокадо, яйцом и зеленью.",
      products: ["Житный хлеб"],
      story: "Тосты с цельнозерновым хлебом — это простой и сытный перекус. Житный хлеб на закваске придаёт блюду насыщенный вкус и надолго даёт ощущение сытости.",
      video: "https://www.youtube.com/embed/dQw4w9WgXcQ",
      ingredients: ["Житный хлеб 2 ломтика", "Авокадо ½ шт", "Яйцо 1 шт", "Зелень", "Соль, перец"],
      published: true
    },
    {
      id: "r3", title: "Перекус с ореховым миксом", image: "assets/img/recipe-r3.svg", time: "5 мин", difficulty: "Лёгко",
      desc: "Энергетический микс орехов и сухофруктов для бодрости в течение дня.",
      products: ["Ореховый микс"],
      story: "Ореховый микс — лучший выбор для перекуса в течение дня. Энергетический состав из орехов и сухофруктов без добавления сахара заряжает бодростью.",
      video: "https://www.youtube.com/embed/dQw4w9WgXcQ",
      ingredients: ["Ореховый микс 30 г", "Чёрный или зелёный чай"],
      published: true
    }
  ],
  news: [
    { id: "n1", title: "Новая линейка полезных закусок в продаже", date: "15 ноября 2026", desc: "Появились чипсы из капусты кейл и ореховые миксы без сахара.", fullText: "", image: "assets/img/news-n1.svg", published: true },
    { id: "n2", title: "Ребрендинг упаковки молочной продукции", date: "1 октября 2026", desc: "Обновили дизайн упаковок — более экологично и современно.", fullText: "", image: "assets/img/news-n2.svg", published: true },
    { id: "n3", title: "Поставки в новые регионы", date: "5 сентября 2026", desc: "Теперь продукция доступна в 15 новых городах России.", fullText: "", image: "assets/img/news-n3.svg", published: true }
  ],
  history: { title: "Наша история", lead: "Бренд основан в 2011 году с идеей сделать натуральное питание доступным каждому. Сегодня мы — производство с собственным контролем качества и сетью партнёров по всей стране.", image: "assets/img/history-img.svg", imageAlt: "История бренда BRAND" },
  timeline: [
    { year: "2011", title: "Основание бренда", desc: "Запуск первого производства натуральных молочных продуктов." },
    { year: "2015", title: "Расширение ассортимента", desc: "Появились хлебобулочные изделия и полезные закуски." },
    { year: "2020", title: "Собственная логистика", desc: "Создана собственная сеть доставки по регионам." },
    { year: "2026", title: "Сегодня", desc: "Более 500 продуктов и 1000 точек продаж по стране." }
  ],
  qualitySection: { kicker: "Стандарты", title: "Стандарты качества", subtitle: "Каждый продукт проходит строгий контроль перед попаданием на полку." },
  quality: [
    { title: "Сертификаты качества", desc: "Все продукты сертифицированы по стандартам ГОСТ и ЕАЭС." },
    { title: "Контроль на каждом этапе", desc: "Лабораторный контроль сырья, производства и готовой продукции." },
    { title: "Экологичное производство", desc: "Минимизация отходов и бережное отношение к природе." }
  ],
  advantagesSection: { kicker: "Преимущества", title: "Почему выбирают нас", subtitle: "Преимущества, которые подтверждаются на практике." },
  advantages: [
    { title: "Натуральный состав", desc: "Без консервантов, красителей и усилителей вкуса." },
    { title: "Свежесть", desc: "Доставка от производства до полки менее чем за 24 часа." },
    { title: "Доступная цена", desc: "Прямые поставки от фермеров без посредников." }
  ]
};
