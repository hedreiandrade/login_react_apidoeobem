import React, { useState, useEffect, useRef, useCallback } from 'react';
import Footer from '../../components/Footer';
import SocialHeader from '../../components/SocialHeader';
import { Alert, Button, Input } from 'reactstrap';
import { api, apiFeed } from '../../services/api';
import '../../styles/Feed.css';
import { useExpireToken } from "../../hooks/expireToken";
import { getInitialsImage } from "../../ultils/initialsImage";
import { getVerifyToken } from "../../ultils/verifyToken";
import { Link } from 'react-router-dom';
import { AiFillHeart } from "react-icons/ai";
import { FaTrash, FaCommentDots, FaTimes, FaImage } from "react-icons/fa";
import { BiRepost } from "react-icons/bi";
import { RiVerifiedBadgeFill } from "react-icons/ri";
import { SiSimpleanalytics } from "react-icons/si";
import { useCountViews } from "../../hooks/useCountViews";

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

export default function FeedPage() {
    useExpireToken();

    const [activeTab, setActiveTab] = useState('explore');
    const [feed, setFeed] = useState([]);
    const [page, setPage] = useState(1);
    const [hasMore, setHasMore] = useState(true);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [explorePosts, setExplorePosts] = useState([]);
    const [explorePage, setExplorePage] = useState(1);
    const [exploreHasMore, setExploreHasMore] = useState(true);
    const [exploreLoading, setExploreLoading] = useState(false);
    const [reelsPosts, setReelsPosts] = useState([]);
    const [reelsPage, setReelsPage] = useState(1);
    const [reelsHasMore, setReelsHasMore] = useState(true);
    const [reelsLoading, setReelsLoading] = useState(false);
    const [likingPosts, setLikingPosts] = useState({});
    const [commentingPosts, setCommentingPosts] = useState({});
    const [expandedComments, setExpandedComments] = useState({});
    const [commentsData, setCommentsData] = useState({});
    const [commentTexts, setCommentTexts] = useState({});
    const [commentsLoading, setCommentsLoading] = useState({});
    const [deletingPosts, setDeletingPosts] = useState({});
    const [repostingPosts, setRepostingPosts] = useState({});
    const [commentMediaFiles, setCommentMediaFiles] = useState({});
    const [commentMediaPreviews, setCommentMediaPreviews] = useState({});
    const commentFileInputRefs = useRef({});
    const [modalImage, setModalImage] = useState(null);
    const observer = useRef();
    const exploreObserver = useRef();
    const reelsObserver = useRef();
    const commentsEndRefs = useRef({});
    const [resetFeedTrigger, setResetFeedTrigger] = useState(0);
    const userId = parseInt(localStorage.getItem('user_id'));
    const name = localStorage.getItem('name') || 'User';
    const [verified_profile, setVerifiedProfile] = useState(false);
    const rawPhoto = localStorage.getItem('photo');
    const token = localStorage.getItem('login_token');
    const isMountedRef = useRef(true);

    // 👇 Incrementa o campo `count_views` localmente (otimista) quando uma view é enfileirada
    const handleViewCounted = useCallback((postId) => {
        const incrementViews = (posts) =>
            posts.map((post) =>
                String(post.post_id) === String(postId)
                    ? { ...post, count_views: (post.count_views || 0) + 1 }
                    : post
            );
        setFeed(incrementViews);
        setExplorePosts(incrementViews);
        setReelsPosts(incrementViews);
    }, []);

    const { observePost } = useCountViews({
        userId,
        token,
        onViewCounted: handleViewCounted
    });

    // popula verificado
    useEffect(() => {
        let cancelled = false;

        const fetchVerifiedStatus = async () => {
            if (!userId || !token) return;
            try {
                const response = await api.get(`/user/${userId}`, {
                    headers: { Authorization: `Bearer ${token}` }
                });
                if (cancelled) return;

                setVerifiedProfile(response.data?.verified_profile === true);
            } catch (err) {
                // silencioso — mantém false
            }
        };

        fetchVerifiedStatus();
        return () => { cancelled = true; };
    }, [userId, token]);

    // cache persistente { user_id: isVerified }
    const verifiedUsersCacheRef = useRef(null);
    if (verifiedUsersCacheRef.current === null) {
        try {
            verifiedUsersCacheRef.current = JSON.parse(localStorage.getItem('users_verified_cache') || '{}');
        } catch {
            verifiedUsersCacheRef.current = {};
        }
    }

    const isValidPhoto = useCallback((photo) => {
        return photo && photo.trim() !== '' && photo !== 'null' && photo !== 'undefined';
    }, []);

    const user = {
        photo: isValidPhoto(rawPhoto) ? rawPhoto : getInitialsImage(name)
    };

    const formatTextWithLinks = useCallback((text) => {
        if (!text || typeof text !== 'string') return text;

        const urlRegex = /(\b(https?:\/\/|www\.)[^\s]+|\b[\w.-]+\.(com|org|net|br|io|co|info|edu|in|gov|me|dev|app)[^\s]*)/gi;

        const parts = [];
        let lastIndex = 0;
        let match;

        const regex = new RegExp(urlRegex.source, urlRegex.flags);
        while ((match = regex.exec(text)) !== null) {
            if (match.index > lastIndex) {
                parts.push(text.substring(lastIndex, match.index));
            }

            let url = match[0];
            let displayUrl = url;
            let href = url;

            if (url.startsWith('www.')) {
                href = `https://${url}`;
            } else if (!url.startsWith('http://') && !url.startsWith('https://')) {
                href = `https://${url}`;
            }

            const punctuationRegex = /[.,;!?]+$/;
            const punctuationMatch = punctuationRegex.exec(url);

            if (punctuationMatch) {
                const cleanUrl = url.substring(0, punctuationMatch.index);
                const punctuation = punctuationMatch[0];

                if (cleanUrl.startsWith('www.')) {
                    href = `https://${cleanUrl}`;
                } else if (!cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://')) {
                    href = `https://${cleanUrl}`;
                }

                parts.push(
                    <a
                        key={`${match.index}-link`}
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                            color: '#1d9bf0',
                            textDecoration: 'none',
                            wordBreak: 'break-word'
                        }}
                        onClick={(e) => e.stopPropagation()}
                        className="text-link"
                    >
                        {cleanUrl}
                    </a>
                );
                parts.push(punctuation);
            } else {
                parts.push(
                    <a
                        key={`${match.index}-link`}
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                            color: '#1d9bf0',
                            textDecoration: 'none',
                            wordBreak: 'break-word'
                        }}
                        onClick={(e) => e.stopPropagation()}
                        className="text-link"
                    >
                        {displayUrl}
                    </a>
                );
            }

            lastIndex = match.index + match[0].length;
        }

        if (lastIndex < text.length) {
            parts.push(text.substring(lastIndex));
        }

        if (parts.length === 0) {
            return text;
        }

        return parts;
    }, []);

    const getOriginalVerified = useCallback((post, ...allArrays) => {
        if (!post) return false;
        if (!post.is_repost) return post.verified_profile === true;

        if (post.original_post_id != null) {
            for (const arr of allArrays) {
                if (!arr) continue;
                const original = arr.find(
                    p => p && p.post_id != null && String(p.post_id) === String(post.original_post_id)
                );
                if (original) return original.verified_profile === true;
            }
        }

        if (post.original_verified_profile !== undefined && post.original_verified_profile !== null) {
            return post.original_verified_profile === true;
        }

        if (post.original_user_id != null && verifiedUsersCacheRef.current[post.original_user_id] !== undefined) {
            return verifiedUsersCacheRef.current[post.original_user_id] === true;
        }

        if (post.user_id != null && String(post.user_id) === String(post.original_user_id)) {
            return post.verified_profile === true;
        }

        return false;
    }, []);

    useEffect(() => {
        let changed = false;
        const cache = verifiedUsersCacheRef.current;
        const allPosts = [...feed, ...explorePosts, ...reelsPosts];

        allPosts.forEach(p => {
            if (!p) return;
            const authorId = !p.is_repost
                ? p.user_id
                : (p.user_id != null && String(p.user_id) === String(p.original_user_id) ? p.original_user_id : null);
            if (authorId != null) {
                const isVerified = p.verified_profile === true;
                if (cache[authorId] !== isVerified) {
                    cache[authorId] = isVerified;
                    changed = true;
                }
            }
        });

        if (changed) {
            try {
                localStorage.setItem('users_verified_cache', JSON.stringify(cache));
            } catch { /* ignore quota errors */ }
        }
    }, [feed, explorePosts, reelsPosts]);

    const handleRepost = useCallback(async (originalPostId, originalUserId, originalDescription, originalMediaLink, originalUserName) => {
        if (repostingPosts[originalPostId]) return;

        setRepostingPosts(prev => ({ ...prev, [originalPostId]: true }));

        try {
            const isValid = await getVerifyToken(token);
            if (!isValid && isMountedRef.current) {
                window.location.href = "/";
                return;
            }

            const repostData = {
                user_id: userId,
                description: originalDescription,
                media_link: originalMediaLink,
                is_repost: true,
                original_user_id: originalUserId,
                original_post_id: originalPostId,
            };

            const response = await apiFeed.post('/rePosts', repostData, {
                headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'application/json'
                }
            });

            if (isMountedRef.current) {
                if (response.data.status === 401) {
                    setError(response.data.error);
                } else {
                    setFeed(prevFeed =>
                        prevFeed.map(post =>
                            post.post_id === originalPostId
                                ? { ...post, number_reposts: (post.number_reposts || 0) + 1 }
                                : post
                        )
                    );
                    setExplorePosts(prevExplore =>
                        prevExplore.map(post =>
                            post.post_id === originalPostId
                                ? { ...post, number_reposts: (post.number_reposts || 0) + 1 }
                                : post
                        )
                    );
                    setReelsPosts(prevReels =>
                        prevReels.map(post =>
                            post.post_id === originalPostId
                                ? { ...post, number_reposts: (post.number_reposts || 0) + 1 }
                                : post
                        )
                    );
                    setPage(1);
                    setFeed([]);
                    setHasMore(true);
                    setResetFeedTrigger(prev => prev + 1);

                    if (activeTab === 'explore') {
                        setExplorePage(1);
                        setExplorePosts([]);
                        setExploreHasMore(true);
                    }
                    if (activeTab === 'reels') {
                        setReelsPage(1);
                        setReelsPosts([]);
                        setReelsHasMore(true);
                    }
                }
            }
        } catch (err) {
            if (isMountedRef.current) {
                setError('Falha ao repostar');
            }
        } finally {
            if (isMountedRef.current) {
                setRepostingPosts(prev => ({ ...prev, [originalPostId]: false }));
            }
        }
    }, [token, repostingPosts, userId, activeTab]);

    const fetchFeed = useCallback(async (pageNum = page) => {
        if (isMountedRef.current) setLoading(true);
        if (isMountedRef.current) setError('');

        try {
            const isValid = await getVerifyToken(token);
            if (!isValid && isMountedRef.current) {
                window.location.href = "/";
                return;
            }

            const response = await apiFeed.get(`/feed/${userId}/${pageNum}/5`, {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            });

            if (isMountedRef.current && response.data.data.length > 0) {
                setFeed(prev => {
                    const existingIds = new Set(prev.map(post => post.post_id));
                    const newPosts = response.data.data.filter(post => !existingIds.has(post.post_id));
                    return [...prev, ...newPosts];
                });
            }

            if (isMountedRef.current && pageNum >= response.data.last_page) {
                setHasMore(false);
            }
        } catch (err) {
            if (isMountedRef.current) {
                if (err.response?.status === 401) {
                    window.location.href = "/";
                    return;
                }
                setError('Falha ao carregar feed');
            }
        } finally {
            if (isMountedRef.current) setLoading(false);
        }
    }, [token, page, userId]);

    const fetchExplore = useCallback(async (pageNum = explorePage) => {
        if (isMountedRef.current) setExploreLoading(true);
        if (isMountedRef.current) setError('');

        try {
            const isValid = await getVerifyToken(token);
            if (!isValid && isMountedRef.current) {
                window.location.href = "/";
                return;
            }

            const response = await apiFeed.get(`/explore/${userId}/${pageNum}/5`, {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            });

            if (isMountedRef.current && response.data.data.length > 0) {
                setExplorePosts(prev => {
                    const existingIds = new Set(prev.map(post => post.post_id));
                    const newPosts = response.data.data.filter(post => !existingIds.has(post.post_id));
                    return [...prev, ...newPosts];
                });
            }

            if (isMountedRef.current && pageNum >= response.data.last_page) {
                setExploreHasMore(false);
            }
        } catch (err) {
            if (isMountedRef.current) {
                if (err.response?.status === 401) {
                    window.location.href = "/";
                    return;
                }
                setError('Falha ao carregar posts explorar');
            }
        } finally {
            if (isMountedRef.current) setExploreLoading(false);
        }
    }, [token, explorePage, userId]);

    const fetchReels = useCallback(async (pageNum = reelsPage) => {
        if (isMountedRef.current) setReelsLoading(true);
        if (isMountedRef.current) setError('');

        try {
            const isValid = await getVerifyToken(token);
            if (!isValid && isMountedRef.current) {
                window.location.href = "/";
                return;
            }

            const response = await apiFeed.get(`/reels/${userId}/${pageNum}/5`, {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            });

            if (isMountedRef.current && response.data.data.length > 0) {
                setReelsPosts(prev => {
                    const existingIds = new Set(prev.map(post => post.post_id));
                    const newPosts = response.data.data.filter(post => !existingIds.has(post.post_id));
                    return [...prev, ...newPosts];
                });
            }

            if (isMountedRef.current && pageNum >= response.data.last_page) {
                setReelsHasMore(false);
            }
        } catch (err) {
            if (isMountedRef.current) {
                if (err.response?.status === 401) {
                    window.location.href = "/";
                    return;
                }
                setError('Falha ao carregar reels');
            }
        } finally {
            if (isMountedRef.current) setReelsLoading(false);
        }
    }, [token, reelsPage, userId]);

    useEffect(() => {
        isMountedRef.current = true;

        if (activeTab === 'feed') {
            if (hasMore) {
                fetchFeed(page);
            }
        } else if (activeTab === 'explore') {
            if (exploreHasMore) {
                fetchExplore(explorePage);
            }
        } else if (activeTab === 'reels') {
            if (reelsHasMore) {
                fetchReels(reelsPage);
            }
        }

        return () => {
            isMountedRef.current = false;
        };
    }, [fetchFeed, fetchExplore, fetchReels, hasMore, exploreHasMore, reelsHasMore, resetFeedTrigger, page, explorePage, reelsPage, activeTab]);

    useEffect(() => {
        if (activeTab === 'feed') {
            if (feed.length === 0 && hasMore) {
                fetchFeed(1);
            }
        } else if (activeTab === 'explore') {
            if (explorePosts.length === 0 && exploreHasMore) {
                fetchExplore(1);
            }
        } else if (activeTab === 'reels') {
            if (reelsPosts.length === 0 && reelsHasMore) {
                fetchReels(1);
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeTab]);

    const lastPostRef = useCallback(node => {
        if (loading || activeTab !== 'feed') return;
        if (observer.current) observer.current.disconnect();

        requestAnimationFrame(() => {
            observer.current = new IntersectionObserver(entries => {
                if (entries[0].isIntersecting && hasMore && isMountedRef.current) {
                    setPage(prevPage => prevPage + 1);
                }
            }, {
                rootMargin: '100px',
                threshold: 0.1
            });

            if (node) observer.current.observe(node);
        });
    }, [loading, hasMore, activeTab]);

    const lastExplorePostRef = useCallback(node => {
        if (exploreLoading || activeTab !== 'explore') return;
        if (exploreObserver.current) exploreObserver.current.disconnect();

        requestAnimationFrame(() => {
            exploreObserver.current = new IntersectionObserver(entries => {
                if (entries[0].isIntersecting && exploreHasMore && isMountedRef.current) {
                    setExplorePage(prevPage => prevPage + 1);
                }
            }, {
                rootMargin: '100px',
                threshold: 0.1
            });

            if (node) exploreObserver.current.observe(node);
        });
    }, [exploreLoading, exploreHasMore, activeTab]);

    const lastReelsPostRef = useCallback(node => {
        if (reelsLoading || activeTab !== 'reels') return;
        if (reelsObserver.current) reelsObserver.current.disconnect();

        requestAnimationFrame(() => {
            reelsObserver.current = new IntersectionObserver(entries => {
                if (entries[0].isIntersecting && reelsHasMore && isMountedRef.current) {
                    setReelsPage(prevPage => prevPage + 1);
                }
            }, {
                rootMargin: '100px',
                threshold: 0.1
            });

            if (node) reelsObserver.current.observe(node);
        });
    }, [reelsLoading, reelsHasMore, activeTab]);

    const handleDeletePost = useCallback(async (postId) => {
        if (deletingPosts[postId]) return;

        setDeletingPosts(prev => ({ ...prev, [postId]: true }));

        try {
            const isValid = await getVerifyToken(token);
            if (!isValid && isMountedRef.current) {
                window.location.href = "/";
                return;
            }
            const response = await apiFeed.delete(`/posts/${postId}`, {
                headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'application/json'
                }
            });

            if (isMountedRef.current) {
                if (response.data.status === 401) {
                    setError('Falha ao deletar o post');
                } else {
                    setFeed(prevFeed => prevFeed.filter(post => post.post_id !== postId));
                    setExplorePosts(prevExplore => prevExplore.filter(post => post.post_id !== postId));
                    setReelsPosts(prevReels => prevReels.filter(post => post.post_id !== postId));
                }
            }
        } catch (err) {
            if (isMountedRef.current) {
                setError('Falha ao deletar post');
            }
        } finally {
            if (isMountedRef.current) {
                setDeletingPosts(prev => ({ ...prev, [postId]: false }));
            }
        }
    }, [token, deletingPosts]);

    const fetchComments = useCallback(async (postId, pageNum = 1) => {
        if (commentsLoading[postId]) return;

        setCommentsLoading(prev => ({ ...prev, [postId]: true }));

        try {
            const isValid = await getVerifyToken(token);
            if (!isValid && isMountedRef.current) {
                window.location.href = "/";
                return;
            }

            const response = await apiFeed.get(`/comments/${userId}/${postId}/${pageNum}/5`, {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            });

            if (isMountedRef.current) {
                setCommentsData(prev => ({
                    ...prev,
                    [postId]: {
                        data: pageNum === 1
                            ? response.data.data || []
                            : [...(prev[postId]?.data || []), ...(response.data.data || [])],
                        currentPage: pageNum,
                        lastPage: response.data.last_page,
                        hasMore: pageNum < response.data.last_page
                    }
                }));
            }

        } catch (err) {
            if (isMountedRef.current) {
                setError('Falha ao carregar comentários');
            }
        } finally {
            if (isMountedRef.current) {
                setCommentsLoading(prev => ({ ...prev, [postId]: false }));
            }
        }
    }, [token, commentsLoading, userId]);

    const toggleComments = useCallback(async (postId) => {
        if (expandedComments[postId]) {
            setExpandedComments(prev => ({
                ...prev,
                [postId]: false
            }));
        } else {
            setExpandedComments(prev => ({
                ...prev,
                [postId]: true
            }));

            if (commentsEndRefs.current[postId]) {
                commentsEndRefs.current[postId] = null;
            }

            await fetchComments(postId, 1);
        }
    }, [expandedComments, fetchComments]);

    const setupCommentsObserver = useCallback((postId) => {
        if (!commentsEndRefs.current[postId]) return;

        const observer = new IntersectionObserver(
            (entries) => {
                if (entries[0].isIntersecting && isMountedRef.current) {
                    const postComments = commentsData[postId];
                    if (postComments?.hasMore && !commentsLoading[postId]) {
                        const nextPage = postComments.currentPage + 1;
                        fetchComments(postId, nextPage);
                    }
                }
            },
            { threshold: 0.1 }
        );

        observer.observe(commentsEndRefs.current[postId]);
        return observer;
    }, [commentsData, commentsLoading, fetchComments]);

    useEffect(() => {
        const observers = {};

        Object.keys(expandedComments).forEach(postId => {
            if (expandedComments[postId] && commentsEndRefs.current[postId]) {
                observers[postId] = setupCommentsObserver(postId);
            }
        });

        return () => {
            Object.values(observers).forEach(observer => {
                if (observer) observer.disconnect();
            });
        };
    }, [expandedComments, commentsData, commentsLoading, setupCommentsObserver]);

    const handleCommentMediaChange = useCallback((postId, e) => {
        const file = e.target.files[0];
        if (file) {
            setCommentMediaFiles(prev => ({ ...prev, [postId]: file }));

            const reader = new FileReader();
            reader.onloadend = () => {
                setCommentMediaPreviews(prev => ({
                    ...prev,
                    [postId]: { url: reader.result, type: file.type }
                }));
            };
            reader.readAsDataURL(file);
        }
        e.target.value = '';
    }, []);

    const removeCommentMedia = useCallback((postId) => {
        setCommentMediaFiles(prev => {
            const newState = { ...prev };
            delete newState[postId];
            return newState;
        });
        setCommentMediaPreviews(prev => {
            const newState = { ...prev };
            delete newState[postId];
            return newState;
        });
    }, []);

    const renderCommentMedia = useCallback((url) => {
        if (!url || typeof url !== 'string') return null;

        const isVideo = url.toLowerCase().match(/\.(mp4|webm|ogg)$/);
        const isImage = url.toLowerCase().match(/\.(jpeg|jpg|gif|png|webp)$/);

        if (isVideo) {
            return (
                <div className="comment-media-container">
                    <video src={url} controls className="comment-media" />
                </div>
            );
        } else if (isImage) {
            return (
                <div
                    className="comment-media-container"
                    onClick={() => setModalImage(url)}
                    style={{ cursor: 'pointer' }}
                >
                    <img src={url} alt="Comment media" className="comment-media" />
                </div>
            );
        }
        return null;
    }, []);

    const handleAddComment = useCallback(async (postId) => {
        const commentText = commentTexts[postId] || '';
        const mediaFile = commentMediaFiles[postId];

        if (!commentText.trim() && !mediaFile) return;

        setCommentingPosts(prev => ({ ...prev, [postId]: true }));
        try {
            const isValid = await getVerifyToken(token);
            if (!isValid && isMountedRef.current) {
                window.location.href = "/";
                return;
            }

            const data = new FormData();
            data.append('post_id', postId);
            data.append('user_id', userId);
            data.append('comment', commentText);
            if (mediaFile) {
                data.append('media_link', mediaFile);
            }

            const response = await apiFeed.post('/comments', data, {
                headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'multipart/form-data'
                }
            });

            if (isMountedRef.current) {
                if (response.data.status === 401) {
                    setError(`Falha ao comentar no post`);
                } else {
                    await fetchComments(postId, 1);
                    setCommentTexts(prev => ({
                        ...prev,
                        [postId]: ''
                    }));
                    removeCommentMedia(postId);

                    setFeed(prevFeed =>
                        prevFeed.map(post =>
                            post.post_id === postId
                                ? { ...post, number_comments: (post.number_comments || 0) + 1 }
                                : post
                        )
                    );
                    setExplorePosts(prevExplore =>
                        prevExplore.map(post =>
                            post.post_id === postId
                                ? { ...post, number_comments: (post.number_comments || 0) + 1 }
                                : post
                        )
                    );
                    setReelsPosts(prevReels =>
                        prevReels.map(post =>
                            post.post_id === postId
                                ? { ...post, number_comments: (post.number_comments || 0) + 1 }
                                : post
                        )
                    );
                }
            }
        } catch (err) {
            if (isMountedRef.current) {
                setError('Falha ao comentar no post');
            }
        } finally {
            if (isMountedRef.current) {
                setCommentingPosts(prev => ({ ...prev, [postId]: false }));
            }
        }
    }, [token, commentTexts, commentMediaFiles, fetchComments, userId, removeCommentMedia]);

    const handleDeleteComment = useCallback(async (postId, commentId) => {
        try {
            const isValid = await getVerifyToken(token);
            if (!isValid && isMountedRef.current) {
                window.location.href = "/";
                return;
            }
            const response = await apiFeed.delete(`/comments/${commentId}`, {
                data: { user_id: userId },
                headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'application/json'
                }
            });

            if (isMountedRef.current) {
                if (response.data.status === 401) {
                    setError(`Falha ao deletar comentário`);
                } else {
                    setCommentsData(prev => ({
                        ...prev,
                        [postId]: {
                            ...prev[postId],
                            data: prev[postId]?.data?.filter(comment => comment.id !== commentId) || []
                        }
                    }));
                    setFeed(prevFeed =>
                        prevFeed.map(post =>
                            post.post_id === postId
                                ? { ...post, number_comments: Math.max(0, (post.number_comments || 1) - 1) }
                                : post
                        )
                    );
                    setExplorePosts(prevExplore =>
                        prevExplore.map(post =>
                            post.post_id === postId
                                ? { ...post, number_comments: Math.max(0, (post.number_comments || 1) - 1) }
                                : post
                        )
                    );
                    setReelsPosts(prevReels =>
                        prevReels.map(post =>
                            post.post_id === postId
                                ? { ...post, number_comments: Math.max(0, (post.number_comments || 1) - 1) }
                                : post
                        )
                    );
                }
            }
        } catch (err) {
            if (isMountedRef.current) {
                setError('Falha ao deletar comentário');
            }
        }
    }, [token, userId]);

    const handleLike = useCallback(async (postId, currentLikes, isCurrentlyLiked) => {
        if (likingPosts[postId]) return;
        setLikingPosts(prev => ({ ...prev, [postId]: true }));
        try {
            const isValid = await getVerifyToken(token);
            if (!isValid && isMountedRef.current) {
                window.location.href = "/";
                return;
            }
            const endpoint = isCurrentlyLiked ? '/unLike' : '/like';
            const data = {
                post_id: postId,
                user_id: userId
            };
            const response = await apiFeed.post(endpoint, data, {
                headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'application/json'
                }
            });

            if (isMountedRef.current) {
                if (response.data.status === 401) {
                    setError(`Falha ao ${isCurrentlyLiked ? 'descurtir' : 'curtir'} post`);
                } else {
                    setFeed(prevFeed =>
                        prevFeed.map(post =>
                            post.post_id === postId
                                ? {
                                    ...post,
                                    number_likes: isCurrentlyLiked ? currentLikes - 1 : currentLikes + 1,
                                    user_has_liked: !isCurrentlyLiked
                                }
                                : post
                        )
                    );
                    setExplorePosts(prevExplore =>
                        prevExplore.map(post =>
                            post.post_id === postId
                                ? {
                                    ...post,
                                    number_likes: isCurrentlyLiked ? currentLikes - 1 : currentLikes + 1,
                                    user_has_liked: !isCurrentlyLiked
                                }
                                : post
                        )
                    );
                    setReelsPosts(prevReels =>
                        prevReels.map(post =>
                            post.post_id === postId
                                ? {
                                    ...post,
                                    number_likes: isCurrentlyLiked ? currentLikes - 1 : currentLikes + 1,
                                    user_has_liked: !isCurrentlyLiked
                                }
                                : post
                        )
                    );
                }
            }
        } catch (err) {
            if (isMountedRef.current) {
                setError(`Falha ao ${isCurrentlyLiked ? 'descurtir' : 'curtir'} post`);
            }
        } finally {
            if (isMountedRef.current) {
                setLikingPosts(prev => ({ ...prev, [postId]: false }));
            }
        }
    }, [token, likingPosts, userId]);

    const handleVideoRef = useCallback((el) => {
        if (!el || el.__io) return;
        const io = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                const v = entry.target;
                if (entry.isIntersecting) {
                    const p = v.play();
                    if (p && typeof p.catch === 'function') p.catch(() => {});
                } else {
                    v.pause();
                }
            });
        }, { threshold: 0.5 });
        io.observe(el);
        el.__io = io;
    }, []);

    const renderMedia = useCallback((url, isPreview = false) => {
        if (!url || typeof url !== 'string') return null;

        const isVideo = url.toLowerCase().match(/\.(mp4|webm|ogg|mov|avi|wmv|flv|mkv|m4v)$/);
        const isImage = url.toLowerCase().match(/\.(jpeg|jpg|gif|png|webp|bmp|svg)$/);

        if (isVideo) {
            return (
                <div className="video-container" style={{ position: 'relative', width: '100%' }}>
                    <video
                        src={url}
                        controls
                        className="post-media"
                        playsInline
                        webkit-playsinline="true"
                        preload="metadata"
                        muted
                        ref={handleVideoRef}
                        style={{
                            width: '100%',
                            height: 'auto',
                            maxHeight: '500px',
                            objectFit: 'contain',
                            backgroundColor: '#000'
                        }}
                        onError={(e) => {
                            console.error('Erro ao carregar vídeo:', url);
                            e.target.style.display = 'none';
                            e.target.parentElement.innerHTML = `
                                <div class="video-error" style="padding: 20px; text-align: center; background: #f8f9fa;">
                                    <p>The video could not be loaded.</p>
                                    <a href="${url}" target="_blank" rel="noopener noreferrer">Open video</a>
                                </div>
                            `;
                        }}
                    >
                        <source src={url} type="video/mp4" />
                        <source src={url} type="video/webm" />
                        <source src={url} type="video/ogg" />
                        Your browser does not support the video tag.
                    </video>
                </div>
            );
        } else if (isImage) {
            return (
                <img
                    src={url}
                    alt="Mídia do post"
                    className="post-media"
                    style={{
                        width: '100%',
                        height: 'auto',
                        maxHeight: '500px',
                        objectFit: 'contain',
                        cursor: 'pointer'
                    }}
                    loading="lazy"
                    onClick={() => setModalImage(url)}
                    onError={(e) => {
                        console.error('Erro ao carregar imagem:', url);
                        e.target.style.display = 'none';
                        e.target.parentElement.innerHTML = `
                            <div class="image-error" style="padding: 20px; text-align: center; background: #f8f9fa;">
                                <p>The image could not be loaded.</p>
                                <a href="${url}" target="_blank" rel="noopener noreferrer">Open image</a>
                            </div>
                        `;
                    }}
                />
            );
        }
        return null;
    }, [handleVideoRef]);

    const userHasLiked = useCallback((post) => {
        return post.user_has_liked === 1 || post.user_has_liked === true;
    }, []);

    const handleCommentTextChange = useCallback((postId, text) => {
        setCommentTexts(prev => ({
            ...prev,
            [postId]: text
        }));
    }, []);

    const renderUserHeader = () => (
        <div className="user-info-header" style={{ marginBottom: '20px', marginTop: '20px' }}>
            <Link to={`/profile/${userId}`}>
                <img
                    src={user.photo}
                    alt="Usuário"
                    className="header-user-photo"
                    style={{
                        width: '130px',
                        height: '130px',
                        objectFit: 'cover',
                        borderRadius: '50%'
                    }}
                    onError={(e) => {
                        e.target.src = getInitialsImage(name);
                    }}
                />
            </Link>
            <div className="header-user-details">
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <h3 className="header-user-name" style={{ margin: 0 }}>{name}</h3>
                    {verified_profile === true && (
                        <RiVerifiedBadgeFill
                            className="verified-badge"
                            title="Verified"
                            size={25}
                        />
                    )}
                </div>
            </div>
        </div>
    );

    const renderImageModal = () => {
        if (!modalImage) return null;
        return (
            <div
                style={{
                    position: 'fixed',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    backgroundColor: 'rgba(0,0,0,0.9)',
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'center',
                    zIndex: 9999,
                    cursor: 'pointer'
                }}
                onClick={() => setModalImage(null)}
            >
                <img
                    src={modalImage}
                    alt="Prévia ampliada"
                    style={{
                        maxWidth: '90%',
                        maxHeight: '90%',
                        objectFit: 'contain'
                    }}
                />
                <button
                    onClick={() => setModalImage(null)}
                    style={{
                        position: 'absolute',
                        top: '20px',
                        right: '20px',
                        backgroundColor: 'rgba(0,0,0,0.7)',
                        color: '#fff',
                        border: 'none',
                        borderRadius: '50%',
                        width: '40px',
                        height: '40px',
                        fontSize: '20px',
                        display: 'flex',
                        justifyContent: 'center',
                        alignItems: 'center',
                        cursor: 'pointer',
                        zIndex: 10000
                    }}
                >
                    <FaTimes />
                </button>
            </div>
        );
    };

    return (
        <div>
            <SocialHeader user={user} />
            <div style={{
                backgroundColor: '#27ADF5',
                width: '100%',
                padding: '0',
                margin: '0',
                boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
                position: 'sticky',
                top: 0,
                zIndex: 100
            }}>
                <div className="col-md-6" style={{ margin: '0 auto', padding: '0' }}>
                    <div style={{
                        display: 'flex',
                        justifyContent: 'center',
                        alignItems: 'center',
                        padding: '0'
                    }}>
                        <div
                            className="tab-item explore-tab"
                            onClick={() => setActiveTab('explore')}
                            style={{
                                flex: 1,
                                padding: '14px 0',
                                textAlign: 'center',
                                cursor: 'pointer',
                                fontWeight: 'bold',
                                color: '#ffffff',
                                fontSize: '16px',
                                position: 'relative',
                                transition: 'all 0.3s ease',
                                backgroundColor: 'transparent',
                                letterSpacing: '0.5px',
                                textTransform: 'uppercase'
                            }}
                        >
                            Explore
                            {activeTab === 'explore' && (
                                <div style={{
                                    position: 'absolute',
                                    bottom: '0',
                                    left: '30%',
                                    right: '30%',
                                    height: '3px',
                                    backgroundColor: '#F5A927',
                                    borderRadius: '3px 3px 0 0'
                                }} />
                            )}
                        </div>
                        <div
                            className="tab-item reels-tab"
                            onClick={() => setActiveTab('reels')}
                            style={{
                                flex: 1,
                                padding: '14px 0',
                                textAlign: 'center',
                                cursor: 'pointer',
                                fontWeight: 'bold',
                                color: '#ffffff',
                                fontSize: '16px',
                                position: 'relative',
                                transition: 'all 0.3s ease',
                                backgroundColor: 'transparent',
                                letterSpacing: '0.5px',
                                textTransform: 'uppercase'
                            }}
                        >
                            Reels
                            {activeTab === 'reels' && (
                                <div style={{
                                    position: 'absolute',
                                    bottom: '0',
                                    left: '30%',
                                    right: '30%',
                                    height: '3px',
                                    backgroundColor: '#F5A927',
                                    borderRadius: '3px 3px 0 0'
                                }} />
                            )}
                        </div>
                        <div
                            className="tab-item feed-tab"
                            onClick={() => setActiveTab('feed')}
                            style={{
                                flex: 1,
                                padding: '14px 0',
                                textAlign: 'center',
                                cursor: 'pointer',
                                fontWeight: 'bold',
                                color: '#ffffff',
                                fontSize: '16px',
                                position: 'relative',
                                transition: 'all 0.3s ease',
                                backgroundColor: 'transparent',
                                letterSpacing: '0.5px',
                                textTransform: 'uppercase'
                            }}
                        >
                            Feed
                            {activeTab === 'feed' && (
                                <div style={{
                                    position: 'absolute',
                                    bottom: '0',
                                    left: '30%',
                                    right: '30%',
                                    height: '3px',
                                    backgroundColor: '#F5A927',
                                    borderRadius: '3px 3px 0 0'
                                }} />
                            )}
                        </div>
                    </div>
                </div>
            </div>

            <div className="col-md-6 App-feed">
                <div className="feed-container" style={{ paddingTop: '20px' }}>
                    {/* Conteúdo da aba Explore */}
                    {activeTab === 'explore' && (
                        <>
                            {renderUserHeader()}
                            {error && <Alert color="danger" fade={false} className="text-center">{error}</Alert>}
                            {explorePosts.map((post, index) => {
                                const isLast = index === explorePosts.length - 1;
                                const photo = isValidPhoto(post.photo)
                                    ? post.photo
                                    : getInitialsImage(post.name);
                                const hasLiked = userHasLiked(post);
                                const isLiking = likingPosts[post.post_id] || false;
                                const isCommenting = commentingPosts[post.post_id] || false;
                                const isCommentsExpanded = expandedComments[post.post_id] || false;
                                const postComments = commentsData[post.post_id]?.data || [];
                                const currentCommentText = commentTexts[post.post_id] || '';
                                const isCommentsLoading = commentsLoading[post.post_id] || false;
                                const hasMoreComments = commentsData[post.post_id]?.hasMore || false;
                                const isDeleting = deletingPosts[post.post_id] || false;
                                const isPostOwner = parseInt(post.user_id) === userId;
                                const isReposting = repostingPosts[post.post_id] || false;
                                const commentMediaPreview = commentMediaPreviews[post.post_id];

                                return (
                                    <div
                                        key={post.post_id}
                                        ref={(el) => {
                                            observePost(post.post_id, el);
                                            if (isLast) lastExplorePostRef(el);
                                        }}
                                        className="post-item"
                                        style={{ marginBottom: '20px' }}
                                    >
                                        <div className="post-header">
                                            {post.is_repost ? (
                                                <>
                                                    <div className="repost-indicator">
                                                        <BiRepost size={14} style={{ marginRight: '5px' }} />
                                                        <small className="text-muted">
                                                            <strong>{post.name}</strong>
                                                            {post.verified_profile === true && (
                                                                <RiVerifiedBadgeFill className="verified-badge" size={14} />
                                                            )}
                                                            {' '}reposted
                                                        </small>
                                                    </div>
                                                    <Link to={`/profile/${post.original_user_id}`}>
                                                        <img
                                                            src={isValidPhoto(post.original_user_photo)
                                                                ? post.original_user_photo
                                                                : getInitialsImage(post.original_user_name || 'Usuário')}
                                                            alt={post.original_user_name}
                                                            className="post-user-photo"
                                                            style={{
                                                                width: '40px',
                                                                height: '40px',
                                                                objectFit: 'cover'
                                                            }}
                                                            onError={(e) => {
                                                                e.target.src = getInitialsImage(post.original_user_name || 'Usuário');
                                                            }}
                                                        />
                                                    </Link>
                                                </>
                                            ) : (
                                                <Link to={`/profile/${post.user_id}`}>
                                                    <img
                                                        src={photo}
                                                        alt={post.name}
                                                        className="post-user-photo"
                                                        style={{
                                                            width: '40px',
                                                            height: '40px',
                                                            objectFit: 'cover'
                                                        }}
                                                        onError={(e) => {
                                                            e.target.src = getInitialsImage(post.name);
                                                        }}
                                                    />
                                                </Link>
                                            )}
                                            <div className="post-user-info">
                                                <div className="post-user-name-container">
                                                    <strong className="post-user-name">
                                                        {post.is_repost ? post.original_user_name : post.name}
                                                        {getOriginalVerified(post, explorePosts, reelsPosts, feed) && (
                                                            <RiVerifiedBadgeFill className="verified-badge" size={16} />
                                                        )}
                                                    </strong>
                                                </div>
                                                <span className="post-date">{new Date(post.created_at).toLocaleDateString()}</span>
                                            </div>

                                            {(isPostOwner || (post.is_repost && post.user_id === userId)) ? (
                                                <Button
                                                    color="link"
                                                    size="sm"
                                                    className="post-delete-btn"
                                                    onClick={() => handleDeletePost(post.post_id)}
                                                    disabled={isDeleting}
                                                    title={post.is_repost ? "Deletar repost" : "Deletar post"}
                                                >
                                                    {isDeleting ? (
                                                        <span className="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
                                                    ) : (
                                                        <FaTrash size={16} />
                                                    )}
                                                </Button>
                                            ) : null}
                                        </div>

                                        <p className="post-description">
                                            {formatTextWithLinks(post.description)}
                                        </p>

                                        <div className="media-container" style={{ marginTop: '10px' }}>
                                            {renderMedia(post.media_link)}
                                        </div>

                                        <div className="post-actions" style={{ marginTop: '10px' }}>
                                            <div className="post-buttons" style={{
                                                display: 'flex',
                                                justifyContent: 'space-between',
                                                alignItems: 'center',
                                                width: '100%',
                                                gap: '8px'
                                            }}>
                                                <Button
                                                    color={hasLiked ? "primary" : "secondary"}
                                                    size="sm"
                                                    onClick={() => handleLike(post.post_id, post.number_likes, hasLiked)}
                                                    disabled={isLiking}
                                                    className="like-button"
                                                    style={{
                                                        flex: 1,
                                                        padding: '4px 8px',
                                                        fontSize: '14px',
                                                        minHeight: '32px',
                                                        borderRadius: '20px'
                                                    }}
                                                >
                                                    {isLiking ? (
                                                        '...'
                                                    ) : (
                                                        <>
                                                            <AiFillHeart
                                                                size={16}
                                                                style={{
                                                                    marginRight: '5px',
                                                                    color: hasLiked ? '#dc3545' : '#6c757d'
                                                                }}
                                                            />
                                                            {formatViews(post.number_likes) || 0}
                                                        </>
                                                    )}
                                                </Button>
                                                <Button
                                                    color="info"
                                                    size="sm"
                                                    onClick={() => toggleComments(post.post_id)}
                                                    className="comment-button"
                                                    style={{
                                                        flex: 1,
                                                        padding: '4px 8px',
                                                        fontSize: '14px',
                                                        minHeight: '32px',
                                                        borderRadius: '20px'
                                                    }}
                                                >
                                                    <FaCommentDots size={16} style={{ marginRight: '5px' }} />
                                                    {formatViews(post.number_comments) || 0}
                                                </Button>
                                                <Button
                                                    color="primary"
                                                    size="sm"
                                                    onClick={() => handleRepost(
                                                        post.post_id,
                                                        post.original_user_id || post.user_id,
                                                        post.description,
                                                        post.media_link,
                                                        post.name
                                                    )}
                                                    disabled={isReposting}
                                                    className="repost-button"
                                                    style={{
                                                        flex: 1,
                                                        padding: '4px 8px',
                                                        fontSize: '14px',
                                                        minHeight: '32px',
                                                        borderRadius: '20px'
                                                    }}
                                                >
                                                    {isReposting ? (
                                                        '...'
                                                    ) : (
                                                        <>
                                                            <BiRepost size={16} style={{ marginRight: '5px' }} />
                                                            {formatViews(post.number_reposts) || 0}
                                                        </>
                                                    )}
                                                </Button>
                                                <Button
                                                    color="dark"
                                                    size="sm"
                                                    className="views-button"
                                                    title="Visualizações"
                                                    style={{
                                                        flex: 1,
                                                        padding: '4px 8px',
                                                        fontSize: '14px',
                                                        minHeight: '32px',
                                                        borderRadius: '20px',
                                                        pointerEvents: 'none',
                                                        opacity: 1
                                                    }}
                                                >
                                                    <SiSimpleanalytics size={16} style={{ marginRight: '5px' }} />
                                                    {formatViews(post.count_views) || 0}
                                                </Button>
                                            </div>
                                        </div>

                                        {isCommentsExpanded && (
                                            <div className="comments-section">
                                                <div className="comments-list">
                                                    {isCommentsLoading && postComments.length === 0 ? (
                                                        <p className="text-center">Loading comments...</p>
                                                    ) : postComments.length > 0 ? (
                                                        <>
                                                            {postComments.map((comment) => {
                                                                const commentUserPhoto = isValidPhoto(comment.photo)
                                                                    ? comment.photo
                                                                    : getInitialsImage(comment.name);

                                                                return (
                                                                    <div key={comment.id} className="comment-item">
                                                                        <div className="comment-header">
                                                                            <Link to={`/profile/${comment.user_id}`}>
                                                                                <img
                                                                                    src={commentUserPhoto}
                                                                                    alt={comment.name}
                                                                                    className="comment-user-photo"
                                                                                    style={{
                                                                                        width: '30px',
                                                                                        height: '30px',
                                                                                        objectFit: 'cover'
                                                                                    }}
                                                                                    onError={(e) => {
                                                                                        e.target.src = getInitialsImage(comment.name);
                                                                                    }}
                                                                                />
                                                                            </Link>
                                                                            <div className="comment-content">
                                                                                <strong className="comment-user-name">
                                                                                    {comment.name}
                                                                                    {comment.verified_profile === true && (
                                                                                        <RiVerifiedBadgeFill className="verified-badge" size={14} />
                                                                                    )}
                                                                                </strong>
                                                                                <p className="comment-text">
                                                                                    {formatTextWithLinks(comment.comment)}
                                                                                </p>
                                                                                {comment.media_link_comment && renderCommentMedia(comment.media_link_comment)}
                                                                                <small className="comment-date">
                                                                                    {new Date(comment.created_at).toLocaleString()}
                                                                                </small>
                                                                            </div>
                                                                            {(parseInt(comment.user_id) === userId || parseInt(post.user_id) === userId) && (
                                                                                <Button
                                                                                    color="link"
                                                                                    size="sm"
                                                                                    className="comment-delete-btn"
                                                                                    onClick={() => handleDeleteComment(post.post_id, comment.id)}
                                                                                    title="Deletar comentário"
                                                                                >
                                                                                    ×
                                                                                </Button>
                                                                            )}
                                                                        </div>
                                                                    </div>
                                                                );
                                                            })}

                                                            {hasMoreComments && (
                                                                <div
                                                                    ref={el => commentsEndRefs.current[post.post_id] = el}
                                                                    style={{ height: '1px', marginTop: '10px' }}
                                                                />
                                                            )}
                                                        </>
                                                    ) : (
                                                        <p className="text-muted text-center no-comments">No comments yet</p>
                                                    )}

                                                    {isCommentsLoading && postComments.length > 0 && (
                                                        <p className="text-center">Loading more comments...</p>
                                                    )}
                                                </div>

                                                <div className="add-comment-form">
                                                    {commentMediaPreview && (
                                                        <div className="comment-media-preview">
                                                            {commentMediaPreview.type.startsWith('video') ? (
                                                                <video
                                                                    src={commentMediaPreview.url}
                                                                    className="comment-media-preview-item"
                                                                    controls
                                                                />
                                                            ) : (
                                                                <img
                                                                    src={commentMediaPreview.url}
                                                                    alt="Preview"
                                                                    className="comment-media-preview-item"
                                                                />
                                                            )}
                                                            <button
                                                                type="button"
                                                                className="comment-media-remove-btn"
                                                                onClick={() => removeCommentMedia(post.post_id)}
                                                                title="Remove media"
                                                            >
                                                                ×
                                                            </button>
                                                        </div>
                                                    )}
                                                    <div className="comment-input-container">
                                                        <Input
                                                            type="textarea"
                                                            value={currentCommentText}
                                                            onChange={e => handleCommentTextChange(post.post_id, e.target.value)}
                                                            placeholder="Write a comment..."
                                                            rows="1"
                                                            className="comment-input"
                                                        />
                                                        <input
                                                            type="file"
                                                            ref={el => commentFileInputRefs.current[post.post_id] = el}
                                                            onChange={(e) => handleCommentMediaChange(post.post_id, e)}
                                                            accept="image/*,video/*"
                                                            style={{ display: 'none' }}
                                                        />
                                                        <div className="comment-actions-row">
                                                            <button
                                                                type="button"
                                                                className="comment-media-btn"
                                                                onClick={() => commentFileInputRefs.current[post.post_id]?.click()}
                                                                title="Attach image or video"
                                                            >
                                                                <FaImage size={18} />
                                                            </button>
                                                            <Button
                                                                color="primary"
                                                                size="sm"
                                                                onClick={() => handleAddComment(post.post_id)}
                                                                disabled={(!currentCommentText.trim() && !commentMediaFiles[post.post_id]) || isCommenting}
                                                                className="comment-submit-btn"
                                                            >
                                                                {isCommenting ? '...' : 'Post'}
                                                            </Button>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                            {exploreLoading && <p className="text-center">Loading...</p>}
                            <br />
                            {!exploreHasMore && <p className="text-center text-muted">No more posts</p>}
                        </>
                    )}

                    {/* Conteúdo da aba Reels */}
                    {activeTab === 'reels' && (
                        <>
                            {renderUserHeader()}
                            {error && <Alert color="danger" fade={false} className="text-center">{error}</Alert>}
                            {reelsPosts.map((post, index) => {
                                const isLast = index === reelsPosts.length - 1;
                                const photo = isValidPhoto(post.photo)
                                    ? post.photo
                                    : getInitialsImage(post.name);
                                const hasLiked = userHasLiked(post);
                                const isLiking = likingPosts[post.post_id] || false;
                                const isCommenting = commentingPosts[post.post_id] || false;
                                const isCommentsExpanded = expandedComments[post.post_id] || false;
                                const postComments = commentsData[post.post_id]?.data || [];
                                const currentCommentText = commentTexts[post.post_id] || '';
                                const isCommentsLoading = commentsLoading[post.post_id] || false;
                                const hasMoreComments = commentsData[post.post_id]?.hasMore || false;
                                const isDeleting = deletingPosts[post.post_id] || false;
                                const isPostOwner = parseInt(post.user_id) === userId;
                                const isReposting = repostingPosts[post.post_id] || false;
                                const commentMediaPreview = commentMediaPreviews[post.post_id];

                                return (
                                    <div
                                        key={post.post_id}
                                        ref={(el) => {
                                            observePost(post.post_id, el);
                                            if (isLast) lastReelsPostRef(el);
                                        }}
                                        className="post-item"
                                        style={{ marginBottom: '20px' }}
                                    >
                                        <div className="post-header">
                                            {post.is_repost ? (
                                                <>
                                                    <div className="repost-indicator">
                                                        <BiRepost size={14} style={{ marginRight: '5px' }} />
                                                        <small className="text-muted">
                                                            <strong>{post.name}</strong>
                                                            {post.verified_profile === true && (
                                                                <RiVerifiedBadgeFill className="verified-badge" size={14} />
                                                            )}
                                                            {' '}reposted
                                                        </small>
                                                    </div>
                                                    <Link to={`/profile/${post.original_user_id}`}>
                                                        <img
                                                            src={isValidPhoto(post.original_user_photo)
                                                                ? post.original_user_photo
                                                                : getInitialsImage(post.original_user_name || 'Usuário')}
                                                            alt={post.original_user_name}
                                                            className="post-user-photo"
                                                            style={{
                                                                width: '40px',
                                                                height: '40px',
                                                                objectFit: 'cover'
                                                            }}
                                                            onError={(e) => {
                                                                e.target.src = getInitialsImage(post.original_user_name || 'Usuário');
                                                            }}
                                                        />
                                                    </Link>
                                                </>
                                            ) : (
                                                <Link to={`/profile/${post.user_id}`}>
                                                    <img
                                                        src={photo}
                                                        alt={post.name}
                                                        className="post-user-photo"
                                                        style={{
                                                            width: '40px',
                                                            height: '40px',
                                                            objectFit: 'cover'
                                                        }}
                                                        onError={(e) => {
                                                            e.target.src = getInitialsImage(post.name);
                                                        }}
                                                    />
                                                </Link>
                                            )}
                                            <div className="post-user-info">
                                                <div className="post-user-name-container">
                                                    <strong className="post-user-name">
                                                        {post.is_repost ? post.original_user_name : post.name}
                                                        {getOriginalVerified(post, reelsPosts, explorePosts, feed) && (
                                                            <RiVerifiedBadgeFill className="verified-badge" size={16} />
                                                        )}
                                                    </strong>
                                                </div>
                                                <span className="post-date">{new Date(post.created_at).toLocaleDateString()}</span>
                                            </div>

                                            {(isPostOwner || (post.is_repost && post.user_id === userId)) ? (
                                                <Button
                                                    color="link"
                                                    size="sm"
                                                    className="post-delete-btn"
                                                    onClick={() => handleDeletePost(post.post_id)}
                                                    disabled={isDeleting}
                                                    title={post.is_repost ? "Deletar repost" : "Deletar post"}
                                                >
                                                    {isDeleting ? (
                                                        <span className="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
                                                    ) : (
                                                        <FaTrash size={16} />
                                                    )}
                                                </Button>
                                            ) : null}
                                        </div>

                                        <p className="post-description">
                                            {formatTextWithLinks(post.description)}
                                        </p>

                                        <div className="media-container" style={{ marginTop: '10px' }}>
                                            {renderMedia(post.media_link)}
                                        </div>

                                        <div className="post-actions" style={{ marginTop: '10px' }}>
                                            <div className="post-buttons" style={{
                                                display: 'flex',
                                                justifyContent: 'space-between',
                                                alignItems: 'center',
                                                width: '100%',
                                                gap: '8px'
                                            }}>
                                                <Button
                                                    color={hasLiked ? "primary" : "secondary"}
                                                    size="sm"
                                                    onClick={() => handleLike(post.post_id, post.number_likes, hasLiked)}
                                                    disabled={isLiking}
                                                    className="like-button"
                                                    style={{
                                                        flex: 1,
                                                        padding: '4px 8px',
                                                        fontSize: '14px',
                                                        minHeight: '32px',
                                                        borderRadius: '20px'
                                                    }}
                                                >
                                                    {isLiking ? (
                                                        '...'
                                                    ) : (
                                                        <>
                                                            <AiFillHeart
                                                                size={16}
                                                                style={{
                                                                    marginRight: '5px',
                                                                    color: hasLiked ? '#dc3545' : '#6c757d'
                                                                }}
                                                            />
                                                            {formatViews(post.number_likes) || 0}
                                                        </>
                                                    )}
                                                </Button>
                                                <Button
                                                    color="info"
                                                    size="sm"
                                                    onClick={() => toggleComments(post.post_id)}
                                                    className="comment-button"
                                                    style={{
                                                        flex: 1,
                                                        padding: '4px 8px',
                                                        fontSize: '14px',
                                                        minHeight: '32px',
                                                        borderRadius: '20px'
                                                    }}
                                                >
                                                    <FaCommentDots size={16} style={{ marginRight: '5px' }} />
                                                    {formatViews(post.number_comments) || 0}
                                                </Button>
                                                <Button
                                                    color="primary"
                                                    size="sm"
                                                    onClick={() => handleRepost(
                                                        post.post_id,
                                                        post.original_user_id || post.user_id,
                                                        post.description,
                                                        post.media_link,
                                                        post.name
                                                    )}
                                                    disabled={isReposting}
                                                    className="repost-button"
                                                    style={{
                                                        flex: 1,
                                                        padding: '4px 8px',
                                                        fontSize: '14px',
                                                        minHeight: '32px',
                                                        borderRadius: '20px'
                                                    }}
                                                >
                                                    {isReposting ? (
                                                        '...'
                                                    ) : (
                                                        <>
                                                            <BiRepost size={16} style={{ marginRight: '5px' }} />
                                                            {formatViews(post.number_reposts) || 0}
                                                        </>
                                                    )}
                                                </Button>
                                                <Button
                                                    color="dark"
                                                    size="sm"
                                                    className="views-button"
                                                    title="Visualizações"
                                                    style={{
                                                        flex: 1,
                                                        padding: '4px 8px',
                                                        fontSize: '14px',
                                                        minHeight: '32px',
                                                        borderRadius: '20px',
                                                        pointerEvents: 'none',
                                                        opacity: 1
                                                    }}
                                                >
                                                    <SiSimpleanalytics size={16} style={{ marginRight: '5px' }} />
                                                    {formatViews(post.count_views) || 0}
                                                </Button>
                                            </div>
                                        </div>

                                        {isCommentsExpanded && (
                                            <div className="comments-section">
                                                <div className="comments-list">
                                                    {isCommentsLoading && postComments.length === 0 ? (
                                                        <p className="text-center">Loading comments...</p>
                                                    ) : postComments.length > 0 ? (
                                                        <>
                                                            {postComments.map((comment) => {
                                                                const commentUserPhoto = isValidPhoto(comment.photo)
                                                                    ? comment.photo
                                                                    : getInitialsImage(comment.name);

                                                                return (
                                                                    <div key={comment.id} className="comment-item">
                                                                        <div className="comment-header">
                                                                            <Link to={`/profile/${comment.user_id}`}>
                                                                                <img
                                                                                    src={commentUserPhoto}
                                                                                    alt={comment.name}
                                                                                    className="comment-user-photo"
                                                                                    style={{
                                                                                        width: '30px',
                                                                                        height: '30px',
                                                                                        objectFit: 'cover'
                                                                                    }}
                                                                                    onError={(e) => {
                                                                                        e.target.src = getInitialsImage(comment.name);
                                                                                    }}
                                                                                />
                                                                            </Link>
                                                                            <div className="comment-content">
                                                                                <strong className="comment-user-name">
                                                                                    {comment.name}
                                                                                    {comment.verified_profile === true && (
                                                                                        <RiVerifiedBadgeFill className="verified-badge" size={14} />
                                                                                    )}
                                                                                </strong>
                                                                                <p className="comment-text">
                                                                                    {formatTextWithLinks(comment.comment)}
                                                                                </p>
                                                                                {comment.media_link_comment && renderCommentMedia(comment.media_link_comment)}
                                                                                <small className="comment-date">
                                                                                    {new Date(comment.created_at).toLocaleString()}
                                                                                </small>
                                                                            </div>
                                                                            {(parseInt(comment.user_id) === userId || parseInt(post.user_id) === userId) && (
                                                                                <Button
                                                                                    color="link"
                                                                                    size="sm"
                                                                                    className="comment-delete-btn"
                                                                                    onClick={() => handleDeleteComment(post.post_id, comment.id)}
                                                                                    title="Deletar comentário"
                                                                                >
                                                                                    ×
                                                                                </Button>
                                                                            )}
                                                                        </div>
                                                                    </div>
                                                                );
                                                            })}

                                                            {hasMoreComments && (
                                                                <div
                                                                    ref={el => commentsEndRefs.current[post.post_id] = el}
                                                                    style={{ height: '1px', marginTop: '10px' }}
                                                                />
                                                            )}
                                                        </>
                                                    ) : (
                                                        <p className="text-muted text-center no-comments">No comments yet</p>
                                                    )}

                                                    {isCommentsLoading && postComments.length > 0 && (
                                                        <p className="text-center">Loading more comments...</p>
                                                    )}
                                                </div>

                                                <div className="add-comment-form">
                                                    {commentMediaPreview && (
                                                        <div className="comment-media-preview">
                                                            {commentMediaPreview.type.startsWith('video') ? (
                                                                <video
                                                                    src={commentMediaPreview.url}
                                                                    className="comment-media-preview-item"
                                                                    controls
                                                                />
                                                            ) : (
                                                                <img
                                                                    src={commentMediaPreview.url}
                                                                    alt="Preview"
                                                                    className="comment-media-preview-item"
                                                                />
                                                            )}
                                                            <button
                                                                type="button"
                                                                className="comment-media-remove-btn"
                                                                onClick={() => removeCommentMedia(post.post_id)}
                                                                title="Remove media"
                                                            >
                                                                ×
                                                            </button>
                                                        </div>
                                                    )}
                                                    <div className="comment-input-container">
                                                        <Input
                                                            type="textarea"
                                                            value={currentCommentText}
                                                            onChange={e => handleCommentTextChange(post.post_id, e.target.value)}
                                                            placeholder="Write a comment..."
                                                            rows="1"
                                                            className="comment-input"
                                                        />
                                                        <input
                                                            type="file"
                                                            ref={el => commentFileInputRefs.current[post.post_id] = el}
                                                            onChange={(e) => handleCommentMediaChange(post.post_id, e)}
                                                            accept="image/*,video/*"
                                                            style={{ display: 'none' }}
                                                        />
                                                        <div className="comment-actions-row">
                                                            <button
                                                                type="button"
                                                                className="comment-media-btn"
                                                                onClick={() => commentFileInputRefs.current[post.post_id]?.click()}
                                                                title="Attach image or video"
                                                            >
                                                                <FaImage size={18} />
                                                            </button>
                                                            <Button
                                                                color="primary"
                                                                size="sm"
                                                                onClick={() => handleAddComment(post.post_id)}
                                                                disabled={(!currentCommentText.trim() && !commentMediaFiles[post.post_id]) || isCommenting}
                                                                className="comment-submit-btn"
                                                            >
                                                                {isCommenting ? '...' : 'Post'}
                                                            </Button>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                            {reelsLoading && <p className="text-center">Loading...</p>}
                            <br />
                            {!reelsHasMore && <p className="text-center text-muted">There are no more reels.</p>}
                        </>
                    )}

                    {/* Conteúdo da aba Feed */}
                    {activeTab === 'feed' && (
                        <>
                            {renderUserHeader()}
                            {error && <Alert color="danger" fade={false} className="text-center">{error}</Alert>}
                            {feed.map((post, index) => {
                                const isLast = index === feed.length - 1;
                                const photo = isValidPhoto(post.photo)
                                    ? post.photo
                                    : getInitialsImage(post.name);
                                const hasLiked = userHasLiked(post);
                                const isLiking = likingPosts[post.post_id] || false;
                                const isCommenting = commentingPosts[post.post_id] || false;
                                const isCommentsExpanded = expandedComments[post.post_id] || false;
                                const postComments = commentsData[post.post_id]?.data || [];
                                const currentCommentText = commentTexts[post.post_id] || '';
                                const isCommentsLoading = commentsLoading[post.post_id] || false;
                                const hasMoreComments = commentsData[post.post_id]?.hasMore || false;
                                const isDeleting = deletingPosts[post.post_id] || false;
                                const isPostOwner = parseInt(post.user_id) === userId;
                                const isReposting = repostingPosts[post.post_id] || false;
                                const commentMediaPreview = commentMediaPreviews[post.post_id];

                                return (
                                    <div
                                        key={post.post_id}
                                        ref={(el) => {
                                            observePost(post.post_id, el);
                                            if (isLast) lastPostRef(el);
                                        }}
                                        className="post-item"
                                        style={{ marginBottom: '20px' }}
                                    >
                                        <div className="post-header">
                                            {post.is_repost ? (
                                                <>
                                                    <div className="repost-indicator">
                                                        <BiRepost size={14} style={{ marginRight: '5px' }} />
                                                        <small className="text-muted">
                                                            <strong>{post.name}</strong>
                                                            {post.verified_profile === true && (
                                                                <RiVerifiedBadgeFill className="verified-badge" size={14} />
                                                            )}
                                                            {' '}reposted
                                                        </small>
                                                    </div>
                                                    <Link to={`/profile/${post.original_user_id}`}>
                                                        <img
                                                            src={isValidPhoto(post.original_user_photo)
                                                                ? post.original_user_photo
                                                                : getInitialsImage(post.original_user_name || 'Usuário')}
                                                            alt={post.original_user_name}
                                                            className="post-user-photo"
                                                            style={{
                                                                width: '40px',
                                                                height: '40px',
                                                                objectFit: 'cover'
                                                            }}
                                                            onError={(e) => {
                                                                e.target.src = getInitialsImage(post.original_user_name || 'Usuário');
                                                            }}
                                                        />
                                                    </Link>
                                                </>
                                            ) : (
                                                <Link to={`/profile/${post.user_id}`}>
                                                    <img
                                                        src={photo}
                                                        alt={post.name}
                                                        className="post-user-photo"
                                                        style={{
                                                            width: '40px',
                                                            height: '40px',
                                                            objectFit: 'cover'
                                                        }}
                                                        onError={(e) => {
                                                            e.target.src = getInitialsImage(post.name);
                                                        }}
                                                    />
                                                </Link>
                                            )}
                                            <div className="post-user-info">
                                                <div className="post-user-name-container">
                                                    <strong className="post-user-name">
                                                        {post.is_repost ? post.original_user_name : post.name}
                                                        {getOriginalVerified(post, feed, reelsPosts, explorePosts) && (
                                                            <RiVerifiedBadgeFill className="verified-badge" size={16} />
                                                        )}
                                                    </strong>
                                                </div>
                                                <span className="post-date">{new Date(post.created_at).toLocaleDateString()}</span>
                                            </div>

                                            {(isPostOwner || (post.is_repost && post.user_id === userId)) ? (
                                                <Button
                                                    color="link"
                                                    size="sm"
                                                    className="post-delete-btn"
                                                    onClick={() => handleDeletePost(post.post_id)}
                                                    disabled={isDeleting}
                                                    title={post.is_repost ? "Deletar repost" : "Deletar post"}
                                                >
                                                    {isDeleting ? (
                                                        <span className="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
                                                    ) : (
                                                        <FaTrash size={16} />
                                                    )}
                                                </Button>
                                            ) : null}
                                        </div>

                                        <p className="post-description">
                                            {formatTextWithLinks(post.description)}
                                        </p>

                                        <div className="media-container" style={{ marginTop: '10px' }}>
                                            {renderMedia(post.media_link)}
                                        </div>

                                        <div className="post-actions" style={{ marginTop: '10px' }}>
                                            <div className="post-buttons" style={{
                                                display: 'flex',
                                                justifyContent: 'space-between',
                                                alignItems: 'center',
                                                width: '100%',
                                                gap: '8px'
                                            }}>
                                                <Button
                                                    color={hasLiked ? "primary" : "secondary"}
                                                    size="sm"
                                                    onClick={() => handleLike(post.post_id, post.number_likes, hasLiked)}
                                                    disabled={isLiking}
                                                    className="like-button"
                                                    style={{
                                                        flex: 1,
                                                        padding: '4px 8px',
                                                        fontSize: '14px',
                                                        minHeight: '32px',
                                                        borderRadius: '20px'
                                                    }}
                                                >
                                                    {isLiking ? (
                                                        '...'
                                                    ) : (
                                                        <>
                                                            <AiFillHeart
                                                                size={16}
                                                                style={{
                                                                    marginRight: '5px',
                                                                    color: hasLiked ? '#dc3545' : '#6c757d'
                                                                }}
                                                            />
                                                            {formatViews(post.number_likes) || 0}
                                                        </>
                                                    )}
                                                </Button>
                                                <Button
                                                    color="info"
                                                    size="sm"
                                                    onClick={() => toggleComments(post.post_id)}
                                                    className="comment-button"
                                                    style={{
                                                        flex: 1,
                                                        padding: '4px 8px',
                                                        fontSize: '14px',
                                                        minHeight: '32px',
                                                        borderRadius: '20px'
                                                    }}
                                                >
                                                    <FaCommentDots size={16} style={{ marginRight: '5px' }} />
                                                    {formatViews(post.number_comments) || 0}
                                                </Button>
                                                <Button
                                                    color="primary"
                                                    size="sm"
                                                    onClick={() => handleRepost(
                                                        post.post_id,
                                                        post.original_user_id || post.user_id,
                                                        post.description,
                                                        post.media_link,
                                                        post.name
                                                    )}
                                                    disabled={isReposting}
                                                    className="repost-button"
                                                    style={{
                                                        flex: 1,
                                                        padding: '4px 8px',
                                                        fontSize: '14px',
                                                        minHeight: '32px',
                                                        borderRadius: '20px'
                                                    }}
                                                >
                                                    {isReposting ? (
                                                        '...'
                                                    ) : (
                                                        <>
                                                            <BiRepost size={16} style={{ marginRight: '5px' }} />
                                                            {formatViews(post.number_reposts) || 0}
                                                        </>
                                                    )}
                                                </Button>
                                                <Button
                                                    color="dark"
                                                    size="sm"
                                                    className="views-button"
                                                    title="Visualizações"
                                                    style={{
                                                        flex: 1,
                                                        padding: '4px 8px',
                                                        fontSize: '14px',
                                                        minHeight: '32px',
                                                        borderRadius: '20px',
                                                        pointerEvents: 'none',
                                                        opacity: 1
                                                    }}
                                                >
                                                    <SiSimpleanalytics size={16} style={{ marginRight: '5px' }} />
                                                    {formatViews(post.count_views) || 0}
                                                </Button>
                                            </div>
                                        </div>

                                        {isCommentsExpanded && (
                                            <div className="comments-section">
                                                <div className="comments-list">
                                                    {isCommentsLoading && postComments.length === 0 ? (
                                                        <p className="text-center">Loading comments...</p>
                                                    ) : postComments.length > 0 ? (
                                                        <>
                                                            {postComments.map((comment) => {
                                                                const commentUserPhoto = isValidPhoto(comment.photo)
                                                                    ? comment.photo
                                                                    : getInitialsImage(comment.name);

                                                                return (
                                                                    <div key={comment.id} className="comment-item">
                                                                        <div className="comment-header">
                                                                            <Link to={`/profile/${comment.user_id}`}>
                                                                                <img
                                                                                    src={commentUserPhoto}
                                                                                    alt={comment.name}
                                                                                    className="comment-user-photo"
                                                                                    style={{
                                                                                        width: '30px',
                                                                                        height: '30px',
                                                                                        objectFit: 'cover'
                                                                                    }}
                                                                                    onError={(e) => {
                                                                                        e.target.src = getInitialsImage(comment.name);
                                                                                    }}
                                                                                />
                                                                            </Link>
                                                                            <div className="comment-content">
                                                                                <strong className="comment-user-name">
                                                                                    {comment.name}
                                                                                    {comment.verified_profile === true && (
                                                                                        <RiVerifiedBadgeFill className="verified-badge" size={14} />
                                                                                    )}
                                                                                </strong>
                                                                                <p className="comment-text">
                                                                                    {formatTextWithLinks(comment.comment)}
                                                                                </p>
                                                                                {comment.media_link_comment && renderCommentMedia(comment.media_link_comment)}
                                                                                <small className="comment-date">
                                                                                    {new Date(comment.created_at).toLocaleString()}
                                                                                </small>
                                                                            </div>
                                                                            {(parseInt(comment.user_id) === userId || parseInt(post.user_id) === userId) && (
                                                                                <Button
                                                                                    color="link"
                                                                                    size="sm"
                                                                                    className="comment-delete-btn"
                                                                                    onClick={() => handleDeleteComment(post.post_id, comment.id)}
                                                                                    title="Deletar comentário"
                                                                                >
                                                                                    ×
                                                                                </Button>
                                                                            )}
                                                                        </div>
                                                                    </div>
                                                                );
                                                            })}

                                                            {hasMoreComments && (
                                                                <div
                                                                    ref={el => commentsEndRefs.current[post.post_id] = el}
                                                                    style={{ height: '1px', marginTop: '10px' }}
                                                                />
                                                            )}
                                                        </>
                                                    ) : (
                                                        <p className="text-muted text-center no-comments">No comments yet</p>
                                                    )}

                                                    {isCommentsLoading && postComments.length > 0 && (
                                                        <p className="text-center">Loading more comments...</p>
                                                    )}
                                                </div>

                                                <div className="add-comment-form">
                                                    {commentMediaPreview && (
                                                        <div className="comment-media-preview">
                                                            {commentMediaPreview.type.startsWith('video') ? (
                                                                <video
                                                                    src={commentMediaPreview.url}
                                                                    className="comment-media-preview-item"
                                                                    controls
                                                                />
                                                            ) : (
                                                                <img
                                                                    src={commentMediaPreview.url}
                                                                    alt="Preview"
                                                                    className="comment-media-preview-item"
                                                                />
                                                            )}
                                                            <button
                                                                type="button"
                                                                className="comment-media-remove-btn"
                                                                onClick={() => removeCommentMedia(post.post_id)}
                                                                title="Remove media"
                                                            >
                                                                ×
                                                            </button>
                                                        </div>
                                                    )}
                                                    <div className="comment-input-container">
                                                        <Input
                                                            type="textarea"
                                                            value={currentCommentText}
                                                            onChange={e => handleCommentTextChange(post.post_id, e.target.value)}
                                                            placeholder="Write a comment..."
                                                            rows="1"
                                                            className="comment-input"
                                                        />
                                                        <input
                                                            type="file"
                                                            ref={el => commentFileInputRefs.current[post.post_id] = el}
                                                            onChange={(e) => handleCommentMediaChange(post.post_id, e)}
                                                            accept="image/*,video/*"
                                                            style={{ display: 'none' }}
                                                        />
                                                        <div className="comment-actions-row">
                                                            <button
                                                                type="button"
                                                                className="comment-media-btn"
                                                                onClick={() => commentFileInputRefs.current[post.post_id]?.click()}
                                                                title="Attach image or video"
                                                            >
                                                                <FaImage size={18} />
                                                            </button>
                                                            <Button
                                                                color="primary"
                                                                size="sm"
                                                                onClick={() => handleAddComment(post.post_id)}
                                                                disabled={(!currentCommentText.trim() && !commentMediaFiles[post.post_id]) || isCommenting}
                                                                className="comment-submit-btn"
                                                            >
                                                                {isCommenting ? '...' : 'Post'}
                                                            </Button>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                            {loading && <p className="text-center">Loading...</p>}
                            <br />
                            {!hasMore && <p className="text-center text-muted">No more posts</p>}
                        </>
                    )}

                    <div style={{ height: '80px' }}></div>
                </div>
            </div>

            {renderImageModal()}

            <Footer showOnScroll={true} />
            <Footer showOnScroll={false} />
        </div>
    );
}