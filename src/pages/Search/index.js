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
import { ImEye } from "react-icons/im";

const MURAL_CACHE_KEY = 'search_mural_cache_v1';
const SCROLL_KEY = 'search_mural_scroll_y';
const PAGE_SIZE = 5;

const getCachedMural = () => {
    try {
        const raw = sessionStorage.getItem(MURAL_CACHE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch { return []; }
};

const jumpTo = (top) => {
    try { window.scrollTo({ top, left: 0, behavior: 'instant' }); }
    catch { window.scrollTo(0, top); }
};

// Formata contagem de views igual ao Instagram:
// 999            -> "999"
// 1.000          -> "1K"
// 25.700         -> "25.7K"
// 213.000        -> "213K"
// 999.400        -> "999K"
// 999.500        -> "1M"    (evita "1000K")
// 1.100.000      -> "1.1M"
// 25.700.000     -> "25.7M"
// 213.000.000    -> "213M"
// 999.500.000    -> "1B"    (evita "1000M")
// 1.234.567.890  -> "1.2B"
// 25.700.000.000 -> "25.7B"
const formatViews = (value) => {
    const n = Number(value) || 0;
    if (!isFinite(n) || n <= 0) return '0';
    if (n < 1000) return String(Math.floor(n));

    // < 100 → 1 casa decimal (25.7K); >= 100 → inteiro (213K)
    const formatUnit = (val, suffix) => {
        if (val < 100) {
            return `${(Math.round(val * 10) / 10).toString().replace(/\.0$/, '')}${suffix}`;
        }
        return `${Math.round(val)}${suffix}`;
    };

    if (n < 1000000) {
        const k = n / 1000;
        if (k < 999.5) return formatUnit(k, 'K');
    }

    if (n < 1000000000) {
        const m = n / 1000000;
        if (m < 999.5) return formatUnit(m, 'M');
    }

    const b = n / 1000000000;
    return formatUnit(b, 'B');
};

export default function Search() {
    const history = useHistory();
    useExpireToken();

    // Pega o ID do usuário logado
    const userId = parseInt(localStorage.getItem('user_id'));

    const [searchTerm, setSearchTerm] = useState('');
    const [searchResults, setSearchResults] = useState([]);
    const [page, setPage] = useState(1);
    const [loading, setLoading] = useState(false);
    const [hasMore, setHasMore] = useState(false);
    const [error, setError] = useState('');
    const [initialLoad, setInitialLoad] = useState(false);
    const [totalPages, setTotalPages] = useState(0);

    // ===== mural =====
    const isReturningFromReels = !!sessionStorage.getItem(SCROLL_KEY);
    const initialCached = isReturningFromReels ? getCachedMural() : [];

    if (!isReturningFromReels) {
        try { sessionStorage.removeItem(MURAL_CACHE_KEY); } catch { /* ignore */ }
    }

    const [muralPosts, setMuralPosts] = useState(initialCached);
    const [muralPage, setMuralPage] = useState(
        initialCached.length > 0 ? Math.floor(initialCached.length / PAGE_SIZE) + 1 : 1
    );
    const [muralHasMore, setMuralHasMore] = useState(true);
    const [muralLoading, setMuralLoading] = useState(false);

    // Inicia invisível APENAS se estiver voltando do Reels
    const [isRestoringScroll, setIsRestoringScroll] = useState(isReturningFromReels);

    const observer = useRef();
    const sentinelObserver = useRef();
    const muralLoadingRef = useRef(false);
    const goingToReelsRef = useRef(false);

    const name = localStorage.getItem('name') || 'User';
    const rawPhoto = localStorage.getItem('photo');

    const isValidPhoto = (photo) =>
        photo && photo.trim() !== '' && photo !== 'null' && photo !== 'undefined';

    const user = {
        photo: isValidPhoto(rawPhoto) ? rawPhoto : getInitialsImage(name)
    };

    // ===== scroll restore (tentativas a cada 10ms) =====
    useLayoutEffect(() => {
        if ('scrollRestoration' in window.history) {
            window.history.scrollRestoration = 'manual';
        }

        // Remove travas de scroll que o Reels possa ter deixado
        document.body.style.overflow = '';
        document.documentElement.style.overflow = '';

        const savedY = sessionStorage.getItem(SCROLL_KEY);

        if (!savedY) {
            setIsRestoringScroll(false);
            return;
        }

        const targetY = parseInt(savedY, 10) || 0;

        let attempts = 0;
        const maxAttempts = 300; // Tenta por até 3 segundos

        const interval = setInterval(() => {
            attempts++;
            jumpTo(targetY);

            // Se chegou na posição exata ou esgotou as tentativas
            if (Math.abs(window.scrollY - targetY) <= 5 || attempts >= maxAttempts) {
                clearInterval(interval);

                // Dá 50ms para o navegador "pintar" a tela e depois mostra
                setTimeout(() => {
                    setIsRestoringScroll(false);
                    sessionStorage.removeItem(SCROLL_KEY);
                }, 50);
            }
        }, 10);

        return () => clearInterval(interval);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        return () => {
            if (!goingToReelsRef.current) {
                try { sessionStorage.removeItem(SCROLL_KEY); } catch { /* ignore */ }
            }
            goingToReelsRef.current = false;
        };
    }, []);

    useEffect(() => {
        if (muralPosts.length > 0) {
            try { sessionStorage.setItem(MURAL_CACHE_KEY, JSON.stringify(muralPosts)); } catch { /* ignore */ }
        }
    }, [muralPosts]);

    // ===== busca de usuários =====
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
            if (!isValid) { window.location.href = "/"; return; }

            const response = await apiFeed.get(
                `/search/${userId}/${encodeURIComponent(term)}/${pageNum}/5`,
                { headers: { Authorization: `Bearer ${token}` } }
            );

            if (response.data && response.data.data) {
                if (append) {
                    setSearchResults(prev => {
                        const existingIds = new Set(prev.map(u => u.id || u.user_id));
                        const newUniqueUsers = response.data.data.filter(u =>
                            !existingIds.has(u.id || u.user_id));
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
    }, [userId]);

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

    // ===== MURAL: Paginação 5 a 5 =====
    const fetchMural = useCallback(async (pageNum) => {
        if (muralLoadingRef.current) return;
        muralLoadingRef.current = true;
        setMuralLoading(true);
        try {
            const token = localStorage.getItem('login_token');
            const isValid = await getVerifyToken(token);
            if (!isValid) { window.location.href = "/"; return; }

            const response = await apiFeed.get(`/searchMural/${userId}/${pageNum}/${PAGE_SIZE}`, {
                headers: { Authorization: `Bearer ${token}` }
            });

            if (response.data && response.data.data) {
                const items = response.data.data;

                setMuralPosts(prev => {
                    const existingIds = new Set(prev.map(p => p.post_id));
                    const newPosts = items.filter(p => !existingIds.has(p.post_id));
                    return [...prev, ...newPosts];
                });

                if (pageNum >= (response.data.last_page || 1) || items.length === 0) {
                    setMuralHasMore(false);
                }
            }
        } catch (err) {
            console.error("Erro ao carregar mural:", err);
            setMuralHasMore(false); // Previne loop infinito caso a API dê erro
        } finally {
            muralLoadingRef.current = false;
            setMuralLoading(false);
        }
    }, [userId]);

    useEffect(() => {
        if (muralHasMore) {
            fetchMural(muralPage);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [muralPage]);

    const sentinelRef = useCallback(node => {
        if (muralLoading || !muralHasMore) {
            if (sentinelObserver.current) sentinelObserver.current.disconnect();
            return;
        }
        if (sentinelObserver.current) sentinelObserver.current.disconnect();

        sentinelObserver.current = new IntersectionObserver(entries => {
            if (entries[0].isIntersecting && !muralLoadingRef.current) {
                setMuralPage(prev => prev + 1);
            }
        }, { rootMargin: '300px', threshold: 0.1 });

        if (node) sentinelObserver.current.observe(node);
    }, [muralLoading, muralHasMore]);

    const handleOpenMuralPost = (index) => {
        goingToReelsRef.current = true;

        // Salva a posição EXATA do scroll global no momento do clique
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
        <div
            className="search-page-wrapper"
            style={{
                opacity: isRestoringScroll ? 0 : 1,
                transition: 'opacity 0.15s ease-in'
            }}
        >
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
                            <Alert color="info" fade={false} className="text-center mx-3 mt-3">
                                No users found for "{searchTerm}"
                            </Alert>
                        )}

                        {searchResults.map((user, index) => {
                            const isLastItem = index === searchResults.length - 1;
                            const userPhoto = isValidPhoto(user.photo) ? user.photo : getInitialsImage(user.name);
                            return (
                                <div key={`${user.id || user.user_id}-${index}`}
                                     ref={isLastItem ? lastResultRef : null}
                                     className="search-result-item">
                                    <Link to={`/profile/${user.id || user.user_id}`} className="search-result-link">
                                        <img src={userPhoto} alt={user.name} className="search-result-photo" />
                                        <div className="search-result-info">
                                            <div className="search-result-header">
                                                <span className="search-result-name">{user.name}</span>
                                                {user.verified_profile === true &&
                                                    <RiVerifiedBadgeFill className="verified-badge" size={14} />}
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
                    <>
                        <div className="search-mural-grid">
                            {muralPosts.map((post, index) => {
                                const isVideo = isVideoMedia(post.media_link);
                                const viewsCount = Number(post.count_views) || 0;
                                return (
                                    <div
                                        key={post.post_id}
                                        className="mural-item"
                                        onClick={() => handleOpenMuralPost(index)}
                                    >
                                        {isVideo ? (
                                            <>
                                                <video
                                                    src={post.media_link}
                                                    className="mural-media"
                                                    muted
                                                />
                                                <div className="mural-video-icon">
                                                    <FaPlay size={20} color="#fff" />
                                                </div>
                                            </>
                                        ) : (
                                            <img
                                                src={post.media_link}
                                                className="mural-media"
                                                alt="Post"
                                            />
                                        )}

                                        {/* NOVO: Contador de visualizações (estilo Instagram) */}
                                        {viewsCount > 0 && (
                                            <div className="mural-views" aria-label={`${viewsCount} views`}>
                                                <ImEye size={15} />
                                                <span>{formatViews(viewsCount)}</span>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>

                        {muralHasMore && (
                            <div ref={sentinelRef} style={{ height: 10, width: '100%', marginTop: 10 }} />
                        )}

                        {muralLoading && (
                            <div className="w-100 text-center py-4">
                                <Spinner color="primary" />
                            </div>
                        )}
                    </>
                )}
            </div>

            <Footer />
        </div>
    );
}