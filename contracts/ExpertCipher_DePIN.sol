pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract ExpertCipherDePIN is ZamaEthereumConfig {
    
    struct CoverageData {
        string name;                    
        euint32 encryptedValue;        
        uint256 publicValue1;          
        uint256 publicValue2;          
        string description;            
        address creator;               
        uint256 timestamp;             
        uint32 decryptedValue; 
        bool isVerified; 
    }
    

    mapping(string => CoverageData) public coverageData;
    
    string[] public coverageIds;
    
    event CoverageDataCreated(string indexed coverageId, address indexed creator);
    event DecryptionVerified(string indexed coverageId, uint32 decryptedValue);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createCoverageData(
        string calldata coverageId,
        string calldata name,
        externalEuint32 encryptedValue,
        bytes calldata inputProof,
        uint256 publicValue1,
        uint256 publicValue2,
        string calldata description
    ) external {
        require(bytes(coverageData[coverageId].name).length == 0, "Coverage data already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedValue, inputProof)), "Invalid encrypted input");
        
        coverageData[coverageId] = CoverageData({
            name: name,
            encryptedValue: FHE.fromExternal(encryptedValue, inputProof),
            publicValue1: publicValue1,
            publicValue2: publicValue2,
            description: description,
            creator: msg.sender,
            timestamp: block.timestamp,
            decryptedValue: 0,
            isVerified: false
        });
        
        FHE.allowThis(coverageData[coverageId].encryptedValue);
        
        FHE.makePubliclyDecryptable(coverageData[coverageId].encryptedValue);
        
        coverageIds.push(coverageId);
        
        emit CoverageDataCreated(coverageId, msg.sender);
    }
    
    function verifyDecryption(
        string calldata coverageId, 
        bytes memory abiEncodedClearValue,
        bytes memory decryptionProof
    ) external {
        require(bytes(coverageData[coverageId].name).length > 0, "Coverage data does not exist");
        require(!coverageData[coverageId].isVerified, "Data already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(coverageData[coverageId].encryptedValue);
        
        FHE.checkSignatures(cts, abiEncodedClearValue, decryptionProof);
        
        uint32 decodedValue = abi.decode(abiEncodedClearValue, (uint32));
        
        coverageData[coverageId].decryptedValue = decodedValue;
        coverageData[coverageId].isVerified = true;
        
        emit DecryptionVerified(coverageId, decodedValue);
    }
    
    function getEncryptedValue(string calldata coverageId) external view returns (euint32) {
        require(bytes(coverageData[coverageId].name).length > 0, "Coverage data does not exist");
        return coverageData[coverageId].encryptedValue;
    }
    
    function getCoverageData(string calldata coverageId) external view returns (
        string memory name,
        uint256 publicValue1,
        uint256 publicValue2,
        string memory description,
        address creator,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedValue
    ) {
        require(bytes(coverageData[coverageId].name).length > 0, "Coverage data does not exist");
        CoverageData storage data = coverageData[coverageId];
        
        return (
            data.name,
            data.publicValue1,
            data.publicValue2,
            data.description,
            data.creator,
            data.timestamp,
            data.isVerified,
            data.decryptedValue
        );
    }
    
    function getAllCoverageIds() external view returns (string[] memory) {
        return coverageIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}