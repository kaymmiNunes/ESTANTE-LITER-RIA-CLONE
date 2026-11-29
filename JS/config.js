// Configurações centrais das APIs públicas (Vanilla JS)
// Observação: em projetos puramente front-end, prefira restringir as chaves por domínio/referrer
// no painel de cada provedor e não versionar chaves privadas em repositórios públicos.
(function (global) {
    global.AppConfig = {
        // Limita a duração de cada consulta, inclusive a leitura da resposta.
        async fetchJson(url, timeoutMs = 6500) {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), timeoutMs);
            try {
                const response = await fetch(url, { signal: controller.signal });
                if (!response.ok) throw new Error('HTTP ' + response.status);
                return await response.json();
            } finally {
                clearTimeout(timer);
            }
        },
        googleBooks: {
            endpoint: 'https://www.googleapis.com/books/v1/volumes',
            // Se quiser usar uma chave própria, preencha aqui; caso contrário, o sistema consulta sem chave.
            apiKey: ''
        },
        openLibrary: {
            searchEndpoint: 'https://openlibrary.org/search.json',
            worksEndpoint: 'https://openlibrary.org/works',
            baseUrl: 'https://openlibrary.org'
        },
        nytBooks: {
            reviewsEndpoint: 'https://api.nytimes.com/svc/books/v3/reviews.json',
            // Opcional: cadastre-se gratuitamente em developer.nytimes.com para obter críticas editoriais do NYT
            apiKey: ''
        },
        recommendation: {
            topCandidatesCount: 10,
            sessionHistoryKey: 'estante_literaria_recent_books_v1',
            maxSessionHistory: 12
        }
    };
})(window);