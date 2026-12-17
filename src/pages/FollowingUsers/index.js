import React, { useEffect, useState, useRef, useCallback } from 'react';
import SocialHeader from '../../components/SocialHeader';
import Header from '../../components/Header';
import Footer from '../../components/Footer';
import { Alert, Spinner } from 'reactstrap';
import { apiFeed } from '../../services/api';
import '../../styles/FollowingList.css';
import { useExpireToken } from "../../hooks/expireToken";
import { getInitialsImage } from "../../ultils/initialsImage";
import { useHistory, Link, useParams } from 'react-router-dom';
import { getVerifyToken } from "../../ultils/verifyToken";
import { RiVerifiedBadgeFill } from "react-icons/ri";
import { FaSearch } from "react-icons/fa";

// Listagem retorna user_id; busca pode retornar following_id (fallback id).
const getProfileId = (f) => f?.user_id || f?.following_id || f?.id;

export default function FollowingList() {
    const history = useHistory();
    const { id } = useParams();   // 👈 ID do usuário dono da lista (vem da rota)

    if (localStorage.getItem('login_token') === null || localStorage.getItem('login_token') === '') {
        history.push("/");
    }
    useExpireToken();

    const [following, setFollowing] = useState([]);
    const [page, setPage] = useState(1);
    const [loading, setLoading] = useState(false);
    const [hasMore, setHasMore] = useState(true);
    const [error, setError] = useState('');
    const [searchTerm, setSearchTerm] = useState('');
    const [initialLoad, setInitialLoad] = useState(false);

    const observer = useRef();
    const loadingRef = useRef(false);
    const activeTermRef = useRef('');
    const generationRef = useRef(0);

    const name = localStorage.getItem('name') || 'User';
    const rawPhoto = localStorage.getItem('photo');

    const isValidPhoto = (photo) => {
        return photo && photo.trim() !== '' && photo !== 'null' && photo !== 'undefined';
    };

    const user = {
        photo: isValidPhoto(rawPhoto) ? rawPhoto : getInitialsImage(name)
    };

    // ===== Busca paginada (followingUsers ou followingUsers/search) =====
    const fetchPage = useCallback(async (term, pageNum, append, genId) => {
        if (genId !== generationRef.current) return;

        loadingRef.current = true;
        setLoading(true);
        setError('');
        try {
            const token = localStorage.getItem('login_token');
            const isValid = await getVerifyToken(token);
            if (!isValid) {
                window.location.href = "/";
                return;
            }

            if (genId !== generationRef.current) return;

            const url = term
                ? `/following/search/${id}/${encodeURIComponent(term)}/${pageNum}/5`
                : `/followingUsers/${id}/${pageNum}/5`;

            const response = await apiFeed.get(url, {
                headers: { Authorization: `Bearer ${token}` }
            });

            if (genId !== generationRef.current) return;

            const data = response.data.data || [];

            if (append) {
                setFollowing(prev => {
                    const existingIds = new Set(prev.map(getProfileId));
                    const newUnique = data.filter(f => !existingIds.has(getProfileId(f)));
                    return [...prev, ...newUnique];
                });
            } else {
                setFollowing(data);
            }

            const lastPage = response.data.last_page || 1;
            const currentPage = response.data.current_page || pageNum;

            if (currentPage >= lastPage || data.length === 0) {
                setHasMore(false);
            } else {
                setHasMore(true);
            }
            setInitialLoad(true);
        } catch (err) {
            if (genId === generationRef.current) {
                setError('Failed to load following');
                setHasMore(false);
            }
        } finally {
            if (genId === generationRef.current) {
                loadingRef.current = false;
                setLoading(false);
            }
        }
    }, [id]);

    // ===== Debounce do termo de busca =====
    useEffect(() => {
        const delay = searchTerm.trim() ? 500 : 0;
        const timer = setTimeout(() => {
            const term = searchTerm.trim();
            generationRef.current += 1;
            const genId = generationRef.current;
            activeTermRef.current = term;
            setPage(1);
            setHasMore(true);
            setInitialLoad(false);
            setFollowing([]);
            fetchPage(term, 1, false, genId);
        }, delay);
        return () => clearTimeout(timer);
    }, [searchTerm, fetchPage]);

    // ===== Paginação (scroll infinito) =====
    useEffect(() => {
        if (page > 1 && hasMore) {
            fetchPage(activeTermRef.current, page, true, generationRef.current);
        }
    }, [page, hasMore, fetchPage]);

    const lastFollowingRef = useCallback(
        node => {
            if (loading || !hasMore) {
                if (observer.current) observer.current.disconnect();
                return;
            }
            if (observer.current) observer.current.disconnect();
            observer.current = new IntersectionObserver(entries => {
                if (entries[0].isIntersecting && hasMore && !loadingRef.current) {
                    setPage(prevPage => prevPage + 1);
                }
            });
            if (node) observer.current.observe(node);
        },
        [loading, hasMore]
    );

    const handleSearchChange = (e) => {
        setSearchTerm(e.target.value);
    };

    const handleClearSearch = () => {
        setSearchTerm('');
    };

    return (
        <div>
            <SocialHeader user={user} />
            <div className="col-md-6 App">
                <div className="following-container">
                    <Header title="Following" />
                    <hr className="my-3" />

                    {/* Barra de busca */}
                    <div className="following-search-bar">
                        <FaSearch className="following-search-icon" />
                        <input
                            type="text"
                            className="following-search-input"
                            placeholder="Search by name or email..."
                            value={searchTerm}
                            onChange={handleSearchChange}
                            autoComplete="off"
                        />
                        {searchTerm && (
                            <button
                                className="following-clear-btn"
                                type="button"
                                onClick={handleClearSearch}
                                aria-label="Clear search"
                            >
                                ×
                            </button>
                        )}
                    </div>

                    {initialLoad && following.length === 0 && !loading && (
                        <Alert color="info" fade={false} className="text-center mt-3">
                            {searchTerm.trim()
                                ? `No following found for "${searchTerm.trim()}"`
                                : 'No following yet'}
                        </Alert>
                    )}

                    {following.map((followingItem, index) => {
                        const isLastItem = index === following.length - 1;
                        const followingPhoto = isValidPhoto(followingItem.photo)
                            ? followingItem.photo
                            : getInitialsImage(followingItem.name);
                        const profileId = getProfileId(followingItem);
                        return (
                            <div
                                key={profileId}
                                ref={isLastItem ? lastFollowingRef : null}
                                className="following-item"
                            >
                                <Link to={`/profile/${profileId}`}>
                                    <img
                                        src={followingPhoto}
                                        alt={followingItem.name}
                                        className="following-photo"
                                    />
                                </Link>
                                <span className="following-name">
                                    {followingItem.name}
                                    {followingItem.verified_profile === true && (
                                        <RiVerifiedBadgeFill
                                            className="verified-badge"
                                            title="Verified"
                                            size={24}
                                        />
                                    )}
                                </span>
                            </div>
                        );
                    })}

                    {loading && (
                        <div className="text-center py-2">
                            <Spinner size="sm" color="primary" /> Loading...
                        </div>
                    )}

                    {error && <Alert color="danger" fade={false} className="text-center">{error}</Alert>}

                    <br />
                    <br />
                    {!hasMore && following.length > 0 && (
                        <p className="text-center text-muted">No more following</p>
                    )}
                    <br />
                </div>
            </div>
            <Footer />
        </div>
    );
}