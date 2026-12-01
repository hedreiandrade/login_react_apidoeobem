import React, { useEffect, useState, useRef, useCallback, useLayoutEffect } from 'react';
import SocialHeader from '../../components/SocialHeader';
import Footer from '../../components/Footer';
import { Alert, Spinner } from 'reactstrap';
import { apiFeed } from '../../services/api';
import '../../styles/Search.css';
import { useExpireToken } from "../../hooks/expireToken";
import { getInitialsImage } from "../../ultils/initialsImage";
import { useHistory, Link } from 'react-router-dom';
import { getVerifyToken } from "../../ultils/verifyToken";
import { RiVerifiedBadgeFill } from "react-icons/ri";
import { FaPlay, FaSearch } from "react-icons/fa";

const MURAL_CACHE_KEY = 'search_mural_cache_v1';
const SCROLL_KEY = 'search_mural_scroll_y';
const PAGE_SIZE = 12;

const getCachedMural = () => {
    try {
        const raw = sessionStorage.getItem(MURAL_CACHE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
};

const jumpTo = (top) => {
    try {
        window.scrollTo({ top, left: 0, behavior: 'instant' });
    } catch {
        window.scrollTo(0, top);
    }
};

export default function Search() {
    const history = useHistory();
    useExpireToken();

    const [searchTerm, setSearchTerm] = useState('');
    const [searchResults, setSearchResults] = useState([]);
    const [page, setPage] = useState(1);
    const [loading, setLoading] = useState(false);
    const [hasMore, setHasMore] = useState(false);
    const [error, setError] = useState('');
    const [initialLoad, setInitialLoad] = useState(false);
    const [totalPages, setTotalPages] = useState(0);

    // === Mural com cache (para restaurar scroll após goBack) ===
    const initialCached = getCachedMural();
    const [muralPosts, setMuralPosts] = useState(initialCached);
    const [muralPage, setMuralPage] = useState(
        initialCached.length > 0 ? Math.max(1, Math.ceil(initialCached.length / PAGE_SIZE)) : 1
    );
    const [muralHasMore, setMuralHasMore] = useState(true);
    const [muralLoading, setMuralLoading] = useState(false);

    const observer = useRef();
    const muralObserver = useRef();
    // Se veio do cache, não busca de novo na primeira renderização
    const skipFirstFetchRef = useRef(initialCached.length > 0);
    // Marca se estamos saindo da página para o Reels (para preservar o scroll)
    const goingToReelsRef = useRef(false);

    const name = localStorage.getItem('name') || 'User';
    const rawPhoto = localStorage.getItem('photo');

    const isValidPhoto = (photo) => {
        return photo && photo.trim() !== '' && photo !== 'null' && photo !== 'undefined';
    };

    const user = {
        photo: isValidPhoto(rawPhoto) ? rawPhoto : getInitialsImage(name)
    };

    // === SCROLL: só restaura quando VOLTA do Reels; senão, força o topo ===
    useLayoutEffect(() => {
        // Desliga restauração automática do browser
        if ('scrollRestoration' in window.history) {
            window.history.scrollRestoration = 'manual';
        }

        const saved = sessionStorage.getItem(SCROLL_KEY);
        // 'POP' = voltou pelo histórico (botão voltar, vindo do Reels)
        const shouldRestore = history.action === 'POP' && !!saved;

        if (!shouldRestore) {
            // Veio da Home (ou de qualquer outra aba) -> começa no TOPO
            sessionStorage.removeItem(SCROLL_KEY);

            jumpTo(0);
            // Reforços: após layout e após possível carga de conteúdo
            requestAnimationFrame(() => jumpTo(0));
            setTimeout(() => jumpTo(0), 40);
            return;
        }

        // Veio de VOLTA do Reels -> restaura a posição salva (instantâneo)
        const y = parseInt(saved, 10) || 0;
        sessionStorage.removeItem(SCROLL_KEY);

        const html = document.documentElement;
        const body = document.body;
        const prevHtml = html.style.scrollBehavior;
        const prevBody = body.style.scrollBehavior;
        // Evita qualquer scroll-behavior:smooth herdado de CSS global
        html.style.scrollBehavior = 'auto';
        body.style.scrollBehavior = 'auto';

        const applyScroll = () => jumpTo(y);

        // 2 rAFs garantem que o layout (com cache) já foi calculado
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                applyScroll();
                setTimeout(applyScroll, 30);
                setTimeout(() => {
                    html.style.scrollBehavior = prevHtml;
                    body.style.scrollBehavior = prevBody;
                }, 80);
            });
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // === Limpa a posição salva ao sair da Search SEM ser para o Reels ===
    useEffect(() => {
        return () => {
            if (!goingToReelsRef.current) {
                try { sessionStorage.removeItem(SCROLL_KEY); } catch { /* ignore */ }
            }
            goingToReelsRef.current = false;
        };
    }, []);

    // === Persiste mural no cache (para próxima volta ser instantânea) ===
    useEffect(() => {
        if (muralPosts.length > 0) {
            try {
                sessionStorage.setItem(MURAL_CACHE_KEY, JSON.stringify(muralPosts));
            } catch { /* ignore */ }
        }
    }, [muralPosts]);

    // --- BUSCA DE USUÁRIOS ---
    const performSearch = useCallback(async (term, pageNum = 1, append = false) => {
        if (!term.trim()) {
            setSearchResults([]);
            setHasMore(false);
            setInitialLoad(false);
            return;
        }

        setLoading(true);
        setError('');
        try {
            const token = localStorage.getItem('login_token');
            const isValid = await getVerifyToken(token);
            if (!isValid) {
                window.location.href = "/";
                return;
            }
            const userId = parseInt(localStorage.getItem('user_id'));
            const response = await apiFeed.get(`/search/${userId}/${encodeURIComponent(term)}/${pageNum}/5`, {
                headers: { Authorization: `Bearer ${token}` }
            });

            if (response.data && response.data.data) {
                if (append) {
                    setSearchResults(prev => {
                        const existingIds = new Set(prev.map(u => u.id || u.user_id));
                        const newUniqueUsers = response.data.data.filter(u =>
                            !existingIds.has(u.id || u.user_id)
                        );
                        return [...prev, ...newUniqueUsers];
                    });
                } else {
                    setSearchResults(response.data.data);
                }
                setTotalPages(response.data.last_page || 1);
                setHasMore(pageNum < (response.data.last_page || 1));
                setInitialLoad(true);
            }
        } catch (err) {
            setError('Failed to load search results');
            setHasMore(false);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        const timer = setTimeout(() => {
            if (searchTerm.trim()) {
                setPage(1);
                performSearch(searchTerm, 1, false);
            } else {
                setSearchResults([]);
                setInitialLoad(false);
                setHasMore(false);
            }
        }, 500);
        return () => clearTimeout(timer);
    }, [searchTerm, performSearch]);

    useEffect(() => {
        if (page > 1 && searchTerm.trim() && hasMore) {
            performSearch(searchTerm, page, true);
        }
    }, [page, searchTerm, hasMore, performSearch]);

    const lastResultRef = useCallback(node => {
        if (loading || !hasMore) {
            if (observer.current) observer.current.disconnect();
            return;
        }
        if (observer.current) observer.current.disconnect();
        observer.current = new IntersectionObserver(entries => {
            if (entries[0].isIntersecting && hasMore && !loading) {
                setPage(prevPage => prevPage + 1);
            }
        }, { threshold: 0.5, rootMargin: '100px' });
        if (node) observer.current.observe(node);
    }, [loading, hasMore]);

    const handleSearchChange = (e) => {
        const value = e.target.value;
        setSearchTerm(value);
        setPage(1);
        setSearchResults([]);
        setHasMore(false);
        setInitialLoad(false);
    };

    const handleClearSearch = () => {
        setSearchTerm('');
        setSearchResults([]);
        setInitialLoad(false);
        setPage(1);
        setHasMore(false);
    };

    // --- MURAL DE POSTS ---
    const fetchMural = useCallback(async (pageNum = muralPage) => {
        if (muralLoading) return;
        setMuralLoading(true);
        try {
            const token = localStorage.getItem('login_token');
            const isValid = await getVerifyToken(token);
            if (!isValid) {
                window.location.href = "/";
                return;
            }

            const response = await apiFeed.get(`/searchMural/${pageNum}/12`, {
                headers: { Authorization: `Bearer ${token}` }
            });

            if (response.data && response.data.data) {
                setMuralPosts(prev => {
                    const existingIds = new Set(prev.map(p => p.post_id));
                    const newPosts = response.data.data.filter(p => !existingIds.has(p.post_id));
                    return [...prev, ...newPosts];
                });

                if (pageNum >= (response.data.last_page || 1)) {
                    setMuralHasMore(false);
                }
            }
        } catch (err) {
            console.error("Erro ao carregar mural:", err);
        } finally {
            setMuralLoading(false);
        }
    }, [muralPage, muralLoading]);

    useEffect(() => {
        // Se veio do cache, pula o primeiro fetch (a próxima página virá no scroll)
        if (skipFirstFetchRef.current) {
            skipFirstFetchRef.current = false;
            return;
        }
        if (muralHasMore) {
            fetchMural(muralPage);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [muralPage]);

    const lastMuralRef = useCallback(node => {
        if (muralLoading) return;
        if (muralObserver.current) muralObserver.current.disconnect();

        requestAnimationFrame(() => {
            muralObserver.current = new IntersectionObserver(entries => {
                if (entries[0].isIntersecting && muralHasMore) {
                    setMuralPage(prev => prev + 1);
                }
            }, { rootMargin: '300px', threshold: 0.1 });
            if (node) muralObserver.current.observe(node);
        });
    }, [muralLoading, muralHasMore]);

    const handleOpenMuralPost = (index) => {
        // Marca que estamos indo para o Reels -> preserva a posição salva
        goingToReelsRef.current = true;
        try {
            sessionStorage.setItem(SCROLL_KEY, String(window.scrollY));
        } catch { /* ignore */ }

        history.push({
            pathname: '/reels-search',
            state: { initialPosts: muralPosts, startIndex: index }
        });
    };

    const isVideoMedia = (link) => {
        if (!link) return false;
        return link.match(/\.(mp4|webm|ogg|mov)$/i) || link.includes('video');
    };

    return (
        <div className="search-page-wrapper">
            <SocialHeader user={user} />

            <div className="search-top-bar">
                <div className="search-input-wrapper">
                    <FaSearch className="search-icon" />
                    <input
                        type="text"
                        className="search-input-custom"
                        placeholder="Search users..."
                        value={searchTerm}
                        onChange={handleSearchChange}
                    />
                    {searchTerm && (
                        <button className="clear-btn-custom" type="button" onClick={handleClearSearch}>
                            ×
                        </button>
                    )}
                </div>
            </div>

            <div className="search-content-area">
                {searchTerm && (
                    <div className="user-search-results">
                        {error && <Alert color="danger">{error}</Alert>}

                        {initialLoad && searchResults.length > 0 && (
                            <div className="search-info mb-2 px-3">
                                <small className="text-muted">
                                    Found {searchResults.length} results
                                    {totalPages > 1 && ` • Page ${page} of ${totalPages}`}
                                </small>
                            </div>
                        )}

                        {initialLoad && searchResults.length === 0 && !loading && (
                            <Alert color="info" fade={false} className="text-center mx-3 mt-3">No users found for "{searchTerm}"</Alert>
                        )}

                        {searchResults.map((user, index) => {
                            const isLastItem = index === searchResults.length - 1;
                            const userPhoto = isValidPhoto(user.photo) ? user.photo : getInitialsImage(user.name);
                            return (
                                <div key={`${user.id || user.user_id}-${index}`} ref={isLastItem ? lastResultRef : null} className="search-result-item">
                                    <Link to={`/profile/${user.id || user.user_id}`} className="search-result-link">
                                        <img src={userPhoto} alt={user.name} className="search-result-photo" />
                                        <div className="search-result-info">
                                            <div className="search-result-header">
                                                <span className="search-result-name">{user.name}</span>
                                                {user.verified_profile === true && <RiVerifiedBadgeFill className="verified-badge" size={14} />}
                                            </div>
                                            {user.email && <span className="search-result-email">{user.email}</span>}
                                        </div>
                                    </Link>
                                </div>
                            );
                        })}
                        {loading && <div className="text-center py-2"><Spinner size="sm" color="primary" /> Loading users...</div>}
                    </div>
                )}

                {!searchTerm && (
                    <div className="search-mural-grid">
                        {muralPosts.map((post, index) => {
                            const isLast = index === muralPosts.length - 1;
                            const isVideo = isVideoMedia(post.media_link);

                            return (
                                <div
                                    key={post.post_id}
                                    className="mural-item"
                                    ref={isLast ? lastMuralRef : null}
                                    onClick={() => handleOpenMuralPost(index)}
                                >
                                    {isVideo ? (
                                        <>
                                            <video
                                                src={post.media_link}
                                                className="mural-media"
                                                muted
                                                onError={(e) => e.target.parentElement.classList.add('media-error')}
                                            />
                                            <div className="mural-video-icon"><FaPlay size={20} color="#fff" /></div>
                                        </>
                                    ) : (
                                        <img
                                            src={post.media_link}
                                            className="mural-media"
                                            alt="Post"
                                            loading="lazy"
                                            onError={(e) => e.target.parentElement.classList.add('media-error')}
                                        />
                                    )}
                                </div>
                            );
                        })}

                        {muralLoading && (
                            <div className="w-100 text-center py-4" style={{ gridColumn: '1 / -1' }}>
                                <Spinner color="primary" />
                            </div>
                        )}
                    </div>
                )}
            </div>

            <Footer />
        </div>
    );
}