import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface CoverageData {
  id: string;
  name: string;
  encryptedCoord: string;
  coverageScore: number;
  placementScore: number;
  timestamp: number;
  creator: string;
  publicValue1: number;
  publicValue2: number;
  isVerified?: boolean;
  decryptedValue?: number;
  encryptedValueHandle?: string;
  efficiency?: number;
  incentive?: number;
}

interface AnalysisData {
  totalNodes: number;
  avgCoverage: number;
  avgEfficiency: number;
  totalIncentive: number;
  privacyScore: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [nodes, setNodes] = useState<CoverageData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingNode, setCreatingNode] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending" as const, 
    message: "" 
  });
  const [newNodeData, setNewNodeData] = useState({ 
    name: "", 
    coordX: "", 
    coordY: "", 
    coverage: "", 
    placement: "" 
  });
  const [selectedNode, setSelectedNode] = useState<CoverageData | null>(null);
  const [decryptedCoord, setDecryptedCoord] = useState<{x: number | null; y: number | null}>({ x: null, y: null });
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [showConnectPrompt, setShowConnectPrompt] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [operationHistory, setOperationHistory] = useState<Array<{action: string; timestamp: number; data?: any}>>([]);
  const [showStats, setShowStats] = useState(true);
  const [animateNodes, setAnimateNodes] = useState(true);

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) {
        return;
      }
      
      if (isInitialized) {
        return;
      }
      
      if (fhevmInitializing) {
        return;
      }
      
      try {
        setFhevmInitializing(true);
        await initialize();
        addToHistory("FHEVM Initialized", { status: "success" });
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
        addToHistory("FHEVM Initialization Failed", { error: error.message });
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
        addToHistory("Load Data Failed", { error: error.message });
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  const addToHistory = (action: string, data?: any) => {
    setOperationHistory(prev => [{
      action,
      timestamp: Date.now(),
      data
    }, ...prev.slice(0, 9)]);
  };

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        console.warn('No contract available');
        setNodes([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const nodesList: CoverageData[] = [];
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          const efficiency = calculateEfficiency(Number(businessData.publicValue1), Number(businessData.publicValue2));
          const incentive = calculateIncentive(Number(businessData.publicValue1), Number(businessData.publicValue2));
          
          nodesList.push({
            id: businessId,
            name: businessData.name,
            encryptedCoord: businessId,
            coverageScore: Number(businessData.publicValue1) || 0,
            placementScore: Number(businessData.publicValue2) || 0,
            timestamp: Number(businessData.timestamp),
            creator: businessData.creator,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0,
            efficiency,
            incentive
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      
      setNodes(nodesList);
      addToHistory("Data Loaded", { count: nodesList.length });
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setNodes([]);
      addToHistory("Data Load Failed", { error: e.message });
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const calculateEfficiency = (coverage: number, placement: number): number => {
    return Math.round((coverage * 0.7 + placement * 0.3) * 10);
  };

  const calculateIncentive = (coverage: number, placement: number): number => {
    return Math.round((coverage * placement) * 100);
  };

  const getAnalysisData = (): AnalysisData => {
    const totalNodes = nodes.length;
    const avgCoverage = totalNodes > 0 ? nodes.reduce((sum, n) => sum + n.coverageScore, 0) / totalNodes : 0;
    const avgEfficiency = totalNodes > 0 ? nodes.reduce((sum, n) => sum + (n.efficiency || 0), 0) / totalNodes : 0;
    const totalIncentive = nodes.reduce((sum, n) => sum + (n.incentive || 0), 0);
    const privacyScore = totalNodes > 0 ? (nodes.filter(n => n.isVerified).length / totalNodes) * 100 : 0;

    return {
      totalNodes,
      avgCoverage: parseFloat(avgCoverage.toFixed(1)),
      avgEfficiency: parseFloat(avgEfficiency.toFixed(1)),
      totalIncentive,
      privacyScore: parseFloat(privacyScore.toFixed(1))
    };
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create nodes" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Wait for FHEVM initialization" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowCreateModal(true);
  };

  const createNode = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingNode(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating node with FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract");
      
      const coordX = parseInt(newNodeData.coordX) || 0;
      const businessId = `node-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, coordX);
      
      const tx = await contract.createBusinessData(
        businessId,
        newNodeData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        parseInt(newNodeData.coverage) || 0,
        parseInt(newNodeData.placement) || 0,
        "DePIN Coverage Node"
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for confirmation..." });
      await tx.wait();
      
      setTransactionStatus({ visible: true, status: "success", message: "Node created successfully!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      setShowCreateModal(false);
      setNewNodeData({ name: "", coordX: "", coordY: "", coverage: "", placement: "" });
      addToHistory("Node Created", { 
        name: newNodeData.name,
        businessId,
        coverage: parseInt(newNodeData.coverage) || 0
      });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      addToHistory("Node Creation Failed", { error: e.message });
    } finally { 
      setCreatingNode(false); 
    }
  };

  const handleDecryptClick = async (businessId: string) => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    return await decryptData(businessId);
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        addToHistory("Data Already Verified", { businessId, value: storedValue });
        return storedValue;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      await loadData();
      
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted successfully!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      addToHistory("Data Decrypted", { businessId, value: clearValue });
      return Number(clearValue);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        await loadData();
        addToHistory("Data Already Verified", { businessId });
        return null;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed: " + (e.message || "Unknown error") 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      addToHistory("Decryption Failed", { businessId, error: e.message });
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const checkAvailability = async () => {
    if (!isConnected) {
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      const isAvailable = await contract.isAvailable();
      if (isAvailable) {
        setTransactionStatus({ visible: true, status: "success", message: "Contract is available" });
        addToHistory("Contract Availability Check", { result: "Available" });
      } else {
        setTransactionStatus({ visible: true, status: "error", message: "Contract not available" });
        addToHistory("Contract Availability Check", { result: "Not Available" });
      }
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
    } catch (e) {
      setTransactionStatus({ visible: true, status: "error", message: "Check failed" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      addToHistory("Availability Check Failed", { error: e.message });
    }
  };

  const filteredNodes = nodes.filter(node => 
    node.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    node.creator.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const analysisData = getAnalysisData();

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading DePIN Coverage System...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>ExpertCipher DePIN</h1>
        </div>
        
        <div className="header-actions">
          <button onClick={checkAvailability} className="check-btn">
            Check Contract
          </button>
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
            title={!isConnected ? "Connect wallet to create" : !isInitialized ? "FHEVM initializing..." : ""}
          >
            + Add Node
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      {!isConnected && (
        <div className="connection-banner">
          <div className="banner-content">
            <span className="banner-icon">🔐</span>
            <div className="banner-text">
              <strong>Connect Your Wallet</strong> to enable FHE encryption/decryption
            </div>
            <button 
              className="banner-close" 
              onClick={() => setShowConnectPrompt(false)}
            >
              ×
            </button>
          </div>
        </div>
      )}
      
      {showConnectPrompt && (
        <div className="modal-overlay">
          <div className="connect-prompt-modal">
            <div className="modal-header">
              <h2>Connect Wallet Required</h2>
              <button onClick={() => setShowConnectPrompt(false)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="connect-icon">🔐</div>
              <h3>Wallet Connection Required</h3>
              <p>To perform this action, you need to:</p>
              
              <div className="connect-steps">
                <div className="step">
                  <div className="step-number">1</div>
                  <div className="step-content">
                    <h4>Connect Your Wallet</h4>
                    <p>Connect your wallet using the button in the top right</p>
                  </div>
                </div>
                
                <div className="step">
                  <div className="step-number">2</div>
                  <div className="step-content">
                    <h4>Initialize FHE SDK</h4>
                    <p>FHEVM will initialize after connection</p>
                  </div>
                </div>
                
                <div className="step">
                  <div className="step-number">3</div>
                  <div className="step-content">
                    <h4>Start Interacting</h4>
                    <p>Add nodes or decrypt encrypted data</p>
                  </div>
                </div>
              </div>
              
              <div className="wallet-connect-center">
                <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setShowConnectPrompt(false)} className="cancel-btn">Cancel</button>
            </div>
          </div>
        </div>
      )}
      
      <div className="main-content-container">
        <div className="stats-panel">
          <div className="panel-header">
            <h3>System Analytics</h3>
            <button className="toggle-btn" onClick={() => setShowStats(!showStats)}>
              {showStats ? "−" : "+"}
            </button>
          </div>
          
          {showStats && (
            <div className="stats-grid">
              <div className="stat-card">
                <div className="stat-label">Total Nodes</div>
                <div className="stat-value">{analysisData.totalNodes}</div>
                <div className="stat-trend">DePIN Network</div>
              </div>
              
              <div className="stat-card">
                <div className="stat-label">Avg Coverage</div>
                <div className="stat-value">{analysisData.avgCoverage}%</div>
                <div className="stat-trend">FHE Protected</div>
              </div>
              
              <div className="stat-card">
                <div className="stat-label">Avg Efficiency</div>
                <div className="stat-value">{analysisData.avgEfficiency}</div>
                <div className="stat-trend">Homomorphic</div>
              </div>
              
              <div className="stat-card">
                <div className="stat-label">Privacy Score</div>
                <div className="stat-value">{analysisData.privacyScore}%</div>
                <div className="stat-trend">Verified</div>
              </div>
              
              <div className="stat-card">
                <div className="stat-label">Total Incentive</div>
                <div className="stat-value">{analysisData.totalIncentive}</div>
                <div className="stat-trend">Cipher Tokens</div>
              </div>
            </div>
          )}
          
          <div className="search-section">
            <div className="search-box">
              <input
                type="text"
                placeholder="Search nodes..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="search-input"
              />
              <span className="search-icon">🔍</span>
            </div>
            <button onClick={loadData} className="refresh-btn" disabled={isRefreshing}>
              {isRefreshing ? "Refreshing..." : "Refresh"}
            </button>
          </div>
        </div>
        
        <div className="content-grid">
          <div className="nodes-section">
            <h2>Coverage Nodes</h2>
            
            {!isConnected && (
              <div className="view-only-notice">
                <div className="notice-icon">👀</div>
                <div className="notice-content">
                  <h4>View Only Mode</h4>
                  <p>Connect wallet to enable FHE operations:</p>
                  <ul>
                    <li>• Add new encrypted nodes</li>
                    <li>• Decrypt and verify data</li>
                    <li>• Full interactive features</li>
                  </ul>
                </div>
              </div>
            )}
            
            <div className="nodes-list">
              {filteredNodes.length === 0 ? (
                <div className="no-nodes">
                  <p>No coverage nodes found</p>
                  <button 
                    className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                    onClick={handleCreateClick}
                    title={!isConnected ? "Connect wallet to create" : !isInitialized ? "FHEVM initializing..." : ""}
                  >
                    {!isConnected ? "Connect Wallet to Add" : "Add First Node"}
                  </button>
                </div>
              ) : filteredNodes.map((node, index) => (
                <div 
                  className={`node-item ${selectedNode?.id === node.id ? "selected" : ""} ${node.isVerified ? "verified" : ""} ${animateNodes ? 'pulse-animation' : ''}`} 
                  key={index}
                  onClick={() => setSelectedNode(node)}
                >
                  <div className="node-header">
                    <div className="node-title">{node.name}</div>
                    <div className={`node-status ${node.isVerified ? 'verified' : 'encrypted'}`}>
                      {node.isVerified ? "🔓 Verified" : "🔐 Encrypted"}
                    </div>
                  </div>
                  <div className="node-meta">
                    <span>Coverage: {node.coverageScore}%</span>
                    <span>Placement: {node.placementScore}</span>
                    <span>Created: {new Date(node.timestamp * 1000).toLocaleDateString()}</span>
                  </div>
                  <div className="node-stats">
                    <div className="node-stat">
                      <span>Efficiency</span>
                      <strong>{node.efficiency}</strong>
                    </div>
                    <div className="node-stat">
                      <span>Incentive</span>
                      <strong>{node.incentive}</strong>
                    </div>
                  </div>
                  <div className="node-creator">Owner: {node.creator.substring(0, 6)}...{node.creator.substring(38)}</div>
                </div>
              ))}
            </div>
          </div>
          
          <div className="history-section">
            <h3>Operation History</h3>
            <div className="history-list">
              {operationHistory.map((op, index) => (
                <div className="history-item" key={index}>
                  <div className="history-time">
                    {new Date(op.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                  </div>
                  <div className="history-action">{op.action}</div>
                </div>
              ))}
              {operationHistory.length === 0 && (
                <div className="no-history">No operations yet</div>
              )}
            </div>
            
            <div className="fhe-flow">
              <h3>FHE Flow</h3>
              <div className="flow-step">
                <div className="step-icon">1</div>
                <div className="step-content">
                  <h4>Coordinate Encryption</h4>
                  <p>Node coordinates encrypted with FHE 🔐</p>
                </div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-icon">2</div>
                <div className="step-content">
                  <h4>On-chain Storage</h4>
                  <p>Encrypted data stored on-chain</p>
                </div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-icon">3</div>
                <div className="step-content">
                  <h4>Offline Decryption</h4>
                  <p>Client performs offline decryption</p>
                </div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-icon">4</div>
                <div className="step-content">
                  <h4>On-chain Verification</h4>
                  <p>Submit proof for verification</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <ModalCreateNode 
          onSubmit={createNode} 
          onClose={() => setShowCreateModal(false)} 
          creating={creatingNode} 
          nodeData={newNodeData} 
          setNodeData={setNewNodeData}
          isEncrypting={isEncrypting}
        />
      )}
      
      {selectedNode && (
        <NodeDetailModal 
          node={selectedNode} 
          onClose={() => { 
            setSelectedNode(null); 
            setDecryptedCoord({ x: null, y: null }); 
          }} 
          decryptedCoord={decryptedCoord} 
          setDecryptedCoord={setDecryptedCoord} 
          isDecrypting={isDecrypting || fheIsDecrypting} 
          decryptData={() => handleDecryptClick(selectedNode.id)}
          isConnected={isConnected}
          isFhevmInitialized={isInitialized && !fhevmInitializing}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

const ModalCreateNode: React.FC<{
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  nodeData: any;
  setNodeData: (data: any) => void;
  isEncrypting: boolean;
}> = ({ onSubmit, onClose, creating, nodeData, setNodeData, isEncrypting }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    if (name === 'coordX' || name === 'coordY') {
      const intValue = value.replace(/[^\d-]/g, '');
      setNodeData({ ...nodeData, [name]: intValue });
    } else {
      setNodeData({ ...nodeData, [name]: value });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="create-node-modal">
        <div className="modal-header">
          <h2>New Coverage Node</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice">
            <strong>FHE 🔐 Encryption</strong>
            <p>X coordinate will be encrypted with FHE (Integer only)</p>
          </div>
          
          <div className="form-group">
            <label>Node Name *</label>
            <input 
              type="text" 
              name="name" 
              value={nodeData.name} 
              onChange={handleChange} 
              placeholder="Enter node name..." 
            />
          </div>
          
          <div className="coord-group">
            <div className="form-group">
              <label>X Coordinate (FHE Encrypted) *</label>
              <input 
                type="number" 
                name="coordX" 
                value={nodeData.coordX} 
                onChange={handleChange} 
                placeholder="X coordinate..." 
                step="1"
              />
              <div className="data-type-label">FHE Encrypted Integer</div>
            </div>
            
            <div className="form-group">
              <label>Y Coordinate</label>
              <input 
                type="number" 
                name="coordY" 
                value={nodeData.coordY} 
                onChange={handleChange} 
                placeholder="Y coordinate..." 
                step="1"
              />
              <div className="data-type-label">Public Data</div>
            </div>
          </div>
          
          <div className="score-group">
            <div className="form-group">
              <label>Coverage Score (0-100) *</label>
              <input 
                type="number" 
                min="0" 
                max="100" 
                name="coverage" 
                value={nodeData.coverage} 
                onChange={handleChange} 
                placeholder="0-100..." 
              />
            </div>
            
            <div className="form-group">
              <label>Placement Score (1-10) *</label>
              <input 
                type="number" 
                min="1" 
                max="10" 
                name="placement" 
                value={nodeData.placement} 
                onChange={handleChange} 
                placeholder="1-10..." 
              />
            </div>
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button 
            onClick={onSubmit} 
            disabled={creating || isEncrypting || !nodeData.name || !nodeData.coordX || !nodeData.coverage || !nodeData.placement} 
            className="submit-btn"
          >
            {creating || isEncrypting ? "Encrypting and Creating..." : "Create Node"}
          </button>
        </div>
      </div>
    </div>
  );
};

const NodeDetailModal: React.FC<{
  node: CoverageData;
  onClose: () => void;
  decryptedCoord: {x: number | null; y: number | null};
  setDecryptedCoord: (value: {x: number | null; y: number | null}) => void;
  isDecrypting: boolean;
  decryptData: () => Promise<number | null>;
  isConnected: boolean;
  isFhevmInitialized: boolean;
}> = ({ node, onClose, decryptedCoord, setDecryptedCoord, isDecrypting, decryptData, isConnected, isFhevmInitialized }) => {
  const handleDecrypt = async () => {
    if (!isConnected) {
      return;
    }
    
    if (!isFhevmInitialized) {
      return;
    }
    
    if (decryptedCoord.x !== null) { 
      setDecryptedCoord({ x: null, y: null }); 
      return; 
    }
    
    const decrypted = await decryptData();
    if (decrypted !== null) {
      setDecryptedCoord({ x: decrypted, y: decrypted });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="node-detail-modal">
        <div className="modal-header">
          <h2>Node Details</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="node-info">
            <div className="info-item">
              <span>Node Name:</span>
              <strong>{node.name}</strong>
            </div>
            <div className="info-item">
              <span>Owner:</span>
              <strong>{node.creator.substring(0, 6)}...{node.creator.substring(38)}</strong>
            </div>
            <div className="info-item">
              <span>Created:</span>
              <strong>{new Date(node.timestamp * 1000).toLocaleDateString()}</strong>
            </div>
            <div className="info-item">
              <span>Coverage Score:</span>
              <strong>{node.coverageScore}%</strong>
            </div>
            <div className="info-item">
              <span>Placement Score:</span>
              <strong>{node.placementScore}/10</strong>
            </div>
          </div>
          
          <div className="data-section">
            <h3>Encrypted Coordinate Data</h3>
            
            <div className="data-row">
              <div className="data-label">X Coordinate:</div>
              <div className="data-value">
                {node.isVerified && node.decryptedValue ? 
                  `${node.decryptedValue} (Verified)` : 
                  decryptedCoord.x !== null ? 
                  `${decryptedCoord.x} (Decrypted)` : 
                  "🔐 FHE Encrypted"
                }
              </div>
              {!isConnected ? (
                <button 
                  className="decrypt-btn disabled"
                  title="Connect wallet to decrypt"
                >
                  🔐 Connect to Decrypt
                </button>
              ) : !isFhevmInitialized ? (
                <button 
                  className="decrypt-btn disabled"
                  title="FHEVM initializing..."
                >
                  ⏳ Initializing...
                </button>
              ) : (
                <button 
                  className={`decrypt-btn ${(node.isVerified || decryptedCoord.x !== null) ? 'decrypted' : ''}`}
                  onClick={handleDecrypt} 
                  disabled={isDecrypting}
                >
                  {isDecrypting ? (
                    "🔓 Verifying..."
                  ) : node.isVerified ? (
                    "✅ Verified"
                  ) : decryptedCoord.x !== null ? (
                    "🔄 Re-verify"
                  ) : (
                    "🔓 Verify Decryption"
                  )}
                </button>
              )}
            </div>
            
            <div className="fhe-info">
              <div className="fhe-icon">🔐</div>
              <div>
                <strong>FHE 🔐 Self-Relaying Decryption</strong>
                <p>Data is encrypted on-chain. Click "Verify Decryption" to perform offline decryption and on-chain verification.</p>
                {!isConnected && (
                  <p className="fhe-warning">⚠️ Wallet connection required</p>
                )}
              </div>
            </div>
          </div>
          
          <div className="stats-grid">
            <div className="stat-card">
              <div className="stat-label">Efficiency Score</div>
              <div className="stat-value">{node.efficiency}</div>
              <div className="stat-trend">Homomorphic Calc</div>
            </div>
            
            <div className="stat-card">
              <div className="stat-label">Incentive Value</div>
              <div className="stat-value">{node.incentive}</div>
              <div className="stat-trend">Cipher Tokens</div>
            </div>
            
            <div className="stat-card">
              <div className="stat-label">Privacy Status</div>
              <div className="stat-value">{node.isVerified ? "Verified" : "Encrypted"}</div>
              <div className="stat-trend">{node.isVerified ? "🔓" : "🔐"}</div>
            </div>
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="close-btn">Close</button>
          {!node.isVerified && isConnected && isFhevmInitialized && (
            <button 
              onClick={handleDecrypt} 
              disabled={isDecrypting}
              className="verify-btn"
            >
              {isDecrypting ? "Verifying..." : "Verify on-chain"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default App;