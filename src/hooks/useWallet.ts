import { useState, useCallback, useEffect } from 'react';
import { WalletState } from '@/types/wallet';

export const useWallet = () => {
  const [walletState, setWalletState] = useState<WalletState>({
    address: null,
    isConnected: false,
    isConnecting: false,
    error: null,
    chainId: null,
    balance: null,
  });

  // Check if MetaMask is installed
  const isMetamaskInstalled = typeof window !== 'undefined' &&
    typeof window.ethereum !== 'undefined' &&
    window.ethereum.isMetaMask;

  // Format balance from wei to ETH
  const formatBalance = (balanceWei: string): string => {
    const balanceInEth = parseInt(balanceWei, 16) / Math.pow(10, 18);
    return balanceInEth.toFixed(4);
  };

  // Get account balance
  const getBalance = useCallback(async (address: string): Promise<string | null> => {
    try {
      const balance = await window.ethereum?.request({
        method: 'eth_getBalance',
        params: [address, 'latest'],
      });
      return balance ? formatBalance(balance) : null;
    } catch (error) {
      console.error('Error getting balance:', error);
      return null;
    }
  }, []);

  // Connect wallet
  const connect = useCallback(async () => {
    if (!isMetamaskInstalled) {
      setWalletState(prev => ({
        ...prev,
        error: 'MetaMask is not installed. Please install MetaMask to continue.',
      }));
      return;
    }

    setWalletState(prev => ({
      ...prev,
      isConnecting: true,
      error: null,
    }));

    try {
      // Request account access
      const accounts = await window.ethereum.request({
        method: 'eth_requestAccounts',
      });

      if (accounts.length === 0) {
        throw new Error('No accounts found');
      }

      const address = accounts[0];

      // Get chain ID
      const chainId = await window.ethereum.request({
        method: 'eth_chainId',
      });

      // Get balance
      const balance = await getBalance(address);

      setWalletState({
        address,
        isConnected: true,
        isConnecting: false,
        error: null,
        chainId,
        balance,
      });

      // Store connection state for auto-reconnect
      localStorage.setItem('walletConnected', 'true');
    } catch (error: unknown) {
      let errorMessage = 'Failed to connect wallet';

      if (error && typeof error === 'object' && 'code' in error) {
        const metamaskError = error as { code: number; message?: string };
        if (metamaskError.code === 4001) {
          errorMessage = 'User rejected the connection request';
        } else if (metamaskError.code === -32002) {
          errorMessage = 'Connection request already pending';
        } else if (metamaskError.message) {
          errorMessage = metamaskError.message;
        }
      } else if (error instanceof Error) {
        errorMessage = error.message;
      }

      setWalletState(prev => ({
        ...prev,
        isConnecting: false,
        error: errorMessage,
      }));
    }
  }, [isMetamaskInstalled, getBalance]);

  // Disconnect wallet
  const disconnect = useCallback(() => {
    setWalletState({
      address: null,
      isConnected: false,
      isConnecting: false,
      error: null,
      chainId: null,
      balance: null,
    });

    // Remove connection state
    localStorage.removeItem('walletConnected');
  }, []);

  // Handle account changes
  const handleAccountsChanged = useCallback((accounts: string[]) => {
    if (accounts.length === 0) {
      disconnect();
    } else if (accounts[0] !== walletState.address) {
      // Account changed, update state
      const newAddress = accounts[0];
      getBalance(newAddress).then(balance => {
        setWalletState(prev => ({
          ...prev,
          address: newAddress,
          balance,
        }));
      });
    }
  }, [disconnect, getBalance, walletState.address]);

  // Handle chain changes
  const handleChainChanged = useCallback((chainId: string) => {
    setWalletState(prev => ({
      ...prev,
      chainId,
    }));

    // Refresh balance when chain changes
    if (walletState.address) {
      getBalance(walletState.address).then(balance => {
        setWalletState(prev => ({
          ...prev,
          balance,
        }));
      });
    }
  }, [getBalance, walletState.address]);

  // Auto-reconnect on page refresh
  useEffect(() => {
    const wasConnected = localStorage.getItem('walletConnected') === 'true';

    if (wasConnected && isMetamaskInstalled && !walletState.isConnected) {
      connect();
    }
  }, [isMetamaskInstalled, walletState.isConnected, connect]);

  // Set up event listeners
  useEffect(() => {
    if (isMetamaskInstalled && window.ethereum) {
      window.ethereum.on('accountsChanged', handleAccountsChanged);
      window.ethereum.on('chainChanged', handleChainChanged);

      return () => {
        if (window.ethereum.removeListener) {
          window.ethereum.removeListener('accountsChanged', handleAccountsChanged);
          window.ethereum.removeListener('chainChanged', handleChainChanged);
        }
      };
    }
  }, [isMetamaskInstalled, handleAccountsChanged, handleChainChanged]);

  return {
    ...walletState,
    isMetamaskInstalled,
    connect,
    disconnect,
  };
};
