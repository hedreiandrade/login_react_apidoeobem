import { useEffect, useRef, useCallback } from 'react';
import { apiFeed } from '../services/api';

const FLUSH_INTERVAL_MS = 30000; // envia a cada 30s
const DWELL_TIME_MS = 1500;      // precisa ficar visível 1.5s para contar

export function useCountViews({ userId, token, onViewCounted }) {
    const pendingQueueRef = useRef([]);
    const countedPostIdsRef = useRef(new Set());
    const elementToPostIdRef = useRef(new WeakMap());
    const postIdToElementRef = useRef(new Map());
    const dwellTimersRef = useRef(new Map());
    const observerRef = useRef(null);

    // Envia o LOTE inteiro em UMA requisição, SEM await (fire-and-forget)
    const flushQueue = useCallback(() => {
        if (pendingQueueRef.current.length === 0 || !userId || !token) return;

        const batch = pendingQueueRef.current.splice(0);
        if (batch.length === 0) return;

        const payload = {
            post_ids: batch,   // <-- array de post_id
            user_id: userId
        };

        apiFeed
            .post('/posts/countViews', payload, {
                headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'application/json'
                }
            })
            .catch(() => {
                // silencioso — fire and forget
            });
    }, [userId, token]);

    const enqueueView = useCallback((postId) => {
        if (!postId || !userId || !token) return;
        if (countedPostIdsRef.current.has(postId)) return;

        countedPostIdsRef.current.add(postId);
        pendingQueueRef.current.push(postId);

        if (typeof onViewCounted === 'function') {
            onViewCounted(postId);
        }
    }, [userId, token, onViewCounted]);

    const getObserver = useCallback(() => {
        if (observerRef.current) return observerRef.current;

        observerRef.current = new IntersectionObserver(
            (entries) => {
                entries.forEach((entry) => {
                    const el = entry.target;
                    const postId = elementToPostIdRef.current.get(el);
                    if (!postId) return;

                    if (entry.isIntersecting) {
                        if (countedPostIdsRef.current.has(postId)) return;
                        if (dwellTimersRef.current.has(postId)) return;

                        const timer = setTimeout(() => {
                            dwellTimersRef.current.delete(postId);
                            enqueueView(postId);
                        }, DWELL_TIME_MS);

                        dwellTimersRef.current.set(postId, timer);
                    } else {
                        const timer = dwellTimersRef.current.get(postId);
                        if (timer) {
                            clearTimeout(timer);
                            dwellTimersRef.current.delete(postId);
                        }
                    }
                });
            },
            {
                threshold: 0.5,
                rootMargin: '0px'
            }
        );

        return observerRef.current;
    }, [enqueueView]);

    const observePost = useCallback((postId, element) => {
        if (!postId) return;

        const observer = getObserver();

        if (!element) {
            const prevEl = postIdToElementRef.current.get(postId);
            if (prevEl) {
                observer.unobserve(prevEl);
                postIdToElementRef.current.delete(postId);
            }
            const timer = dwellTimersRef.current.get(postId);
            if (timer) {
                clearTimeout(timer);
                dwellTimersRef.current.delete(postId);
            }
            return;
        }

        const existingEl = postIdToElementRef.current.get(postId);
        if (existingEl === element) return;

        if (existingEl) {
            observer.unobserve(existingEl);
        }

        elementToPostIdRef.current.set(element, postId);
        postIdToElementRef.current.set(postId, element);
        observer.observe(element);
    }, [getObserver]);

    useEffect(() => {
        // Envio periódico a cada 30s
        const intervalId = setInterval(() => {
            flushQueue();
        }, FLUSH_INTERVAL_MS);

        // Sair da tela: aba escondida (troca de tab / minimizar)
        const handleVisibilityChange = () => {
            if (document.visibilityState === 'hidden') {
                flushQueue();
            }
        };

        // Sair da tela: fechar / recarregar / navegar para fora
        const handleBeforeUnload = () => {
            flushQueue();
        };

        // Mobile: pagehide é mais confiável que beforeunload
        const handlePageHide = () => {
            flushQueue();
        };

        document.addEventListener('visibilitychange', handleVisibilityChange);
        window.addEventListener('beforeunload', handleBeforeUnload);
        window.addEventListener('pagehide', handlePageHide);

        // Copia os refs para variáveis locais para o cleanup
        // (são mutados in-place, então a variável local aponta para a mesma instância)
        const dwellTimers = dwellTimersRef.current;
        const pendingQueue = pendingQueueRef.current;
        const observerInstance = observerRef.current;

        return () => {
            clearInterval(intervalId);

            document.removeEventListener('visibilitychange', handleVisibilityChange);
            window.removeEventListener('beforeunload', handleBeforeUnload);
            window.removeEventListener('pagehide', handlePageHide);

            if (observerInstance) {
                observerInstance.disconnect();
                observerRef.current = null;
            }

            dwellTimers.forEach((timer) => clearTimeout(timer));
            dwellTimers.clear();

            // Flush final ao desmontar o componente
            if (pendingQueue.length > 0) {
                flushQueue();
            }
        };
    }, [flushQueue]);

    return {
        observePost,
        flushQueue
    };
}