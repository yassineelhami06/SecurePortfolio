// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @title SecurePortfolio
/// @notice Stores only metadata (IPFS CID, Keccak-256 hash, version, permissions).
///         The documents stay encrypted off-chain on IPFS; AES keys never go on-chain.
contract SecurePortfolio {
    // ---------------------------------------------------------------------
    // Data
    // ---------------------------------------------------------------------
    struct Portfolio {
        string ipfsCID;
        bytes32 portfolioHash;
        uint256 createdAt;
        uint256 updatedAt;
        uint256 version;
        bool exists;
    }

    struct PortfolioVersion {
        string ipfsCID;
        bytes32 portfolioHash;
        uint256 timestamp;
        uint256 version;
    }

    /// @dev Blockchain Administrator: deploys the contract and can pause it.
    address public admin;
    bool public paused;

    mapping(address => Portfolio) private portfolios;
    mapping(address => PortfolioVersion[]) private history;
    mapping(address => mapping(address => bool)) private authorized;

    // ---------------------------------------------------------------------
    // Events
    // ---------------------------------------------------------------------
    event PortfolioCreated(address indexed candidate, string ipfsCID, bytes32 portfolioHash, uint256 version, uint256 timestamp);
    event PortfolioUpdated(address indexed candidate, string ipfsCID, bytes32 portfolioHash, uint256 version, uint256 timestamp);
    event RecruiterAuthorized(address indexed candidate, address indexed recruiter, uint256 timestamp);
    event RecruiterRevoked(address indexed candidate, address indexed recruiter, uint256 timestamp);
    event PortfolioVerified(address indexed candidate, address indexed verifier, bytes32 checkedHash, bool valid, uint256 timestamp);
    event PausedChanged(bool paused);

    // ---------------------------------------------------------------------
    // Modifiers
    // ---------------------------------------------------------------------
    modifier onlyAdmin() {
        require(msg.sender == admin, "Only admin");
        _;
    }

    modifier whenNotPaused() {
        require(!paused, "Contract paused");
        _;
    }

    modifier portfolioExists(address _candidate) {
        require(portfolios[_candidate].exists, "Portfolio not found");
        _;
    }

    /// @dev The candidate or a recruiter authorized by that candidate.
    modifier canRead(address _candidate) {
        require(
            msg.sender == _candidate || authorized[_candidate][msg.sender],
            "Recruiter not authorized"
        );
        _;
    }

    constructor() {
        admin = msg.sender;
    }

    // ---------------------------------------------------------------------
    // Candidate actions
    // ---------------------------------------------------------------------
    function createPortfolio(string calldata _ipfsCID, bytes32 _portfolioHash) external whenNotPaused {
        require(!portfolios[msg.sender].exists, "Portfolio already exists");
        require(bytes(_ipfsCID).length > 0, "Empty CID");
        require(_portfolioHash != bytes32(0), "Empty hash");

        portfolios[msg.sender] = Portfolio({
            ipfsCID: _ipfsCID,
            portfolioHash: _portfolioHash,
            createdAt: block.timestamp,
            updatedAt: block.timestamp,
            version: 1,
            exists: true
        });
        history[msg.sender].push(PortfolioVersion(_ipfsCID, _portfolioHash, block.timestamp, 1));

        emit PortfolioCreated(msg.sender, _ipfsCID, _portfolioHash, 1, block.timestamp);
    }

    /// @notice New encrypted file version (new CID + new hash). Previous versions stay in the history.
    function updatePortfolio(string calldata _ipfsCID, bytes32 _portfolioHash)
        external
        whenNotPaused
        portfolioExists(msg.sender)
    {
        require(bytes(_ipfsCID).length > 0, "Empty CID");
        require(_portfolioHash != bytes32(0), "Empty hash");

        Portfolio storage p = portfolios[msg.sender];
        p.ipfsCID = _ipfsCID;
        p.portfolioHash = _portfolioHash;
        p.updatedAt = block.timestamp;
        p.version += 1;

        history[msg.sender].push(PortfolioVersion(_ipfsCID, _portfolioHash, block.timestamp, p.version));

        emit PortfolioUpdated(msg.sender, _ipfsCID, _portfolioHash, p.version, block.timestamp);
    }

    function authorizeRecruiter(address _recruiter) external portfolioExists(msg.sender) {
        require(_recruiter != address(0), "Invalid recruiter");
        require(_recruiter != msg.sender, "Candidate cannot authorize self");
        require(!authorized[msg.sender][_recruiter], "Already authorized");

        authorized[msg.sender][_recruiter] = true;
        emit RecruiterAuthorized(msg.sender, _recruiter, block.timestamp);
    }

    function revokeRecruiter(address _recruiter) external portfolioExists(msg.sender) {
        require(authorized[msg.sender][_recruiter], "Recruiter not authorized");

        authorized[msg.sender][_recruiter] = false;
        emit RecruiterRevoked(msg.sender, _recruiter, block.timestamp);
    }

    // ---------------------------------------------------------------------
    // Reading (candidate or authorized recruiter only)
    // ---------------------------------------------------------------------
    function isRecruiterAuthorized(address _candidate, address _recruiter) external view returns (bool) {
        return authorized[_candidate][_recruiter];
    }

    function getPortfolio(address _candidate)
        external
        view
        portfolioExists(_candidate)
        canRead(_candidate)
        returns (
            string memory ipfsCID,
            bytes32 portfolioHash,
            uint256 createdAt,
            uint256 updatedAt,
            uint256 version
        )
    {
        Portfolio storage p = portfolios[_candidate];
        return (p.ipfsCID, p.portfolioHash, p.createdAt, p.updatedAt, p.version);
    }

    function getPortfolioHistory(address _candidate)
        external
        view
        portfolioExists(_candidate)
        canRead(_candidate)
        returns (PortfolioVersion[] memory)
    {
        return history[_candidate];
    }

    // ---------------------------------------------------------------------
    // Integrity verification
    // ---------------------------------------------------------------------
    /// @notice Free check (no transaction): does this hash match the one registered on-chain?
    function isPortfolioHashValid(address _candidate, bytes32 _hash)
        external
        view
        portfolioExists(_candidate)
        returns (bool)
    {
        return portfolios[_candidate].portfolioHash == _hash;
    }

    /// @notice Same check, but logged in an event (costs a transaction).
    function verifyPortfolio(address _candidate, bytes32 _hash)
        external
        portfolioExists(_candidate)
        canRead(_candidate)
        returns (bool)
    {
        bool valid = portfolios[_candidate].portfolioHash == _hash;
        emit PortfolioVerified(_candidate, msg.sender, _hash, valid, block.timestamp);
        return valid;
    }

    // ---------------------------------------------------------------------
    // Administration
    // ---------------------------------------------------------------------
    function setPaused(bool _paused) external onlyAdmin {
        paused = _paused;
        emit PausedChanged(_paused);
    }
}
